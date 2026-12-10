-- =====================================================================
-- Incubation LMS — item 11: set a student's current level (placement).
-- An admin with the new "progress.adjust" permission (the super admin always) moves a student to level N:
-- tasks in levels 1..N-1 become approved with source 'placement' (not a review: no reviewer, no AI, one push
-- to the student), placement-marked tasks in levels N+ are taken back, real submissions are kept unless the
-- admin ticks "also reset submitted work". Every placement is stored (placements) and audited, and reports
-- show it. Placement rows do not count as activity (streaks, "last active", "stuck", "tasks done this month").
-- Paste into Supabase → SQL Editor → Run. Safe to re-run.
-- =====================================================================

alter table public.task_progress add column if not exists source text;
alter table public.task_progress drop constraint if exists task_progress_source_check;
alter table public.task_progress add constraint task_progress_source_check check (source is null or source = 'placement');

alter table public.profiles drop constraint if exists profiles_permissions_check;
alter table public.profiles add constraint profiles_permissions_check check (permissions <@ array[
  'students.create', 'students.edit', 'students.delete', 'passwords.reset', 'review', 'attendance',
  'announcements', 'settings', 'progress.adjust']::text[]);

create table if not exists public.placements (
  id          bigint generated always as identity primary key,
  student_id  uuid not null references public.profiles (id) on delete cascade,
  track_id    text not null,
  from_level  int,
  level_no    int not null check (level_no >= 1),
  level_title text,
  placed_by   uuid references public.profiles (id) on delete set null,
  placed_by_name text,
  added       int not null default 0,
  removed     int not null default 0,
  skipped     int not null default 0,
  reset_work  boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists placements_student_idx on public.placements (student_id, created_at desc);
create index if not exists placements_by_idx on public.placements (placed_by);
alter table public.placements enable row level security;
drop policy if exists "placements: staff in scope or own" on public.placements;
create policy "placements: staff in scope or own" on public.placements for select to authenticated
  using (student_id = (select auth.uid()) or student_id = any ((select public._my_student_ids())::uuid[]));
revoke all on public.placements from anon, authenticated;
grant select on public.placements to authenticated;

-- ---------------------------------------------------------------- guard: placement bypass (checked again here)
create or replace function public.task_progress_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  admin boolean := public.is_admin();
begin
  -- Deleting a trainer sets reviewed_by to null through the foreign key; let that through untouched.
  if tg_op = 'UPDATE' and pg_trigger_depth() > 1 and new.reviewed_by is null
     and (new.student_id, new.task_id, new.status, new.proof, new.feedback)
         is not distinct from (old.student_id, old.task_id, old.status, old.proof, old.feedback) then
    return new;
  end if;
  -- The AI reviewer (Edge Function with the service key, via ai_finish) sets status/feedback itself.
  if coalesce((select auth.jwt()) ->> 'role', '') = 'service_role' then
    new.updated_at := now();
    return new;
  end if;
  -- admin_set_level: set only inside that function, and the permission is checked again here.
  if current_setting('app.placement', true) = 'on' then
    if not (public.has_perm('progress.adjust') and public._staff_can_see(new.student_id)) then
      raise exception 'You do not have permission to adjust progress.';
    end if;
    new.updated_at := now();
    return new;
  end if;
  new.updated_at := now();
  if not admin then
    if tg_op = 'UPDATE' and old.status = 'approved' then raise exception 'This task is already approved and locked.'; end if;
    if new.status not in ('done', 'submitted') then raise exception 'Students can only mark tasks done or submit them for review.'; end if;
    if new.status = 'submitted' and coalesce(btrim(new.proof), '') = '' then
      raise exception 'Please add your proof (link or answer) before submitting.';
    end if;
    new.student_id  := (select auth.uid());
    new.reviewed_by := case when tg_op = 'UPDATE' then old.reviewed_by end;
    new.reviewed_at := case when tg_op = 'UPDATE' then old.reviewed_at end;
    new.feedback    := case when tg_op = 'UPDATE' then old.feedback end;
    new.source      := null;
  else
    if not public.has_perm('review') then raise exception 'You do not have permission to review work.'; end if;
    if not public._staff_can_see(new.student_id) then raise exception 'Student not found.'; end if;
    if new.status in ('approved', 'changes_requested')
       and (tg_op = 'INSERT' or new.status is distinct from old.status or new.feedback is distinct from old.feedback) then
      new.reviewed_by := (select auth.uid());
      new.reviewed_at := now();
      new.source := null; -- a real review replaces a placement mark
    end if;
  end if;
  return new;
end;
$$;

-- No AI review for anything placement writes (e.g. a submission put back into review when moving back).
create or replace function public.ai_on_progress()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mode text;
  r      public.ai_reviews;
begin
  if current_setting('app.placement', true) = 'on' then return null; end if;
  if new.status = 'submitted' and (tg_op = 'INSERT' or old.status is distinct from 'submitted' or old.proof is distinct from new.proof) then
    if (select ai_enabled from public.app_settings where id = 1) then
      v_mode := public._ai_mode(new.task_id);
      if v_mode in ('auto', 'assist') and exists (select 1 from public.task_catalog where task_id = new.task_id and proof in ('link', 'text')) then
        if public._ai_enqueue(new.student_id, new.task_id, new.proof, v_mode) is not null then perform public._kick_ai(); end if;
      end if;
    end if;
  elsif tg_op = 'UPDATE' and new.status in ('approved', 'changes_requested') and new.reviewed_by is not null
        and old.status is distinct from new.status then
    select * into r from public.ai_reviews
     where student_id = new.student_id and task_id = new.task_id and status = 'done' and applied is null
     order by created_at desc limit 1;
    if r.id is not null then
      update public.ai_reviews
         set applied = case when (r.decision = 'approve') = (new.status = 'approved') then 'trainer' else 'overridden' end
       where id = r.id;
    end if;
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------- the action
create or replace function public.admin_set_level(p_student uuid, p_level int, p_skip text[] default '{}', p_reset_submitted boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  st         public.profiles;
  v_max      int;
  v_title    text;
  v_from     int;
  v_prev     int;
  v_added    int := 0;
  v_reverted int := 0;
  v_removed  int := 0;
  v_reset    int := 0;
  v_skip     text[] := coalesce(p_skip, '{}');
begin
  perform public._rate_limit('admin_set_level', 60, interval '1 hour');
  if not public.has_perm('progress.adjust') then raise exception 'You do not have permission to adjust progress.'; end if;
  select * into st from public.profiles where id = p_student and role = 'student';
  if st.id is null or not public._staff_can_see(p_student) then raise exception 'Student not found.'; end if;
  if st.track_id is null then raise exception 'Assign a field to this student first.'; end if;
  select max(level_no) into v_max from public.task_catalog where track_id = st.track_id;
  if v_max is null then raise exception 'The roadmap list is not on the server yet. Reload the page and try again.'; end if;
  if p_level is null or p_level < 1 or p_level > v_max then raise exception 'Pick a level between 1 and %.', v_max; end if;
  if exists (select 1 from unnest(v_skip) s(id)
              where not exists (select 1 from public.task_catalog c where c.task_id = s.id and c.track_id = st.track_id and c.level_no < p_level)) then
    raise exception 'Only tasks in levels before Level % can be left open.', p_level;
  end if;
  select level_title into v_title from public.task_catalog where track_id = st.track_id and level_no = p_level limit 1;
  -- Where the student was: first level that is not fully done (approved/done) before this change.
  select min(c.level_no) into v_from from public.task_catalog c
   where c.track_id = st.track_id
     and not exists (select 1 from public.task_progress t where t.student_id = p_student and t.task_id = c.task_id and t.status in ('done', 'approved'));

  select level_no into v_prev from public.placements where student_id = p_student order by created_at desc limit 1;

  perform set_config('app.placement', 'on', true);

  -- Levels before N: complete, unless the student already did it or the admin left it open.
  insert into public.task_progress (student_id, task_id, level_id, status, source)
  select p_student, c.task_id, c.level_id, 'approved', 'placement'
    from public.task_catalog c
   where c.track_id = st.track_id and c.level_no < p_level and not (c.task_id = any (v_skip))
  on conflict (student_id, task_id) do update
     set status = 'approved', source = 'placement'
   where public.task_progress.status in ('submitted', 'changes_requested');
  get diagnostics v_added = row_count;

  -- Placement marks in level N and above, and on tasks the admin left open: take them back.
  -- A mark that covered real work (it has proof) goes back to review instead of disappearing.
  with back as (
    select t.task_id from public.task_progress t join public.task_catalog c on c.task_id = t.task_id
     where t.student_id = p_student and t.source = 'placement' and (c.level_no >= p_level or c.task_id = any (v_skip))
  )
  update public.task_progress t set status = 'submitted', source = null
    from back where t.student_id = p_student and t.task_id = back.task_id and coalesce(btrim(t.proof), '') <> ''
     and not p_reset_submitted;
  get diagnostics v_reverted = row_count;
  delete from public.task_progress t using public.task_catalog c
   where t.student_id = p_student and c.task_id = t.task_id and t.source = 'placement'
     and (c.level_no >= p_level or c.task_id = any (v_skip));
  get diagnostics v_removed = row_count;

  -- Optional: clear the student's own work from level N up (only when the admin ticked it).
  if p_reset_submitted then
    delete from public.task_progress t using public.task_catalog c
     where t.student_id = p_student and c.task_id = t.task_id and c.level_no >= p_level;
    get diagnostics v_reset = row_count;
  end if;

  perform set_config('app.placement', 'off', true);

  insert into public.placements (student_id, track_id, from_level, level_no, level_title, placed_by, placed_by_name, added, removed, skipped, reset_work)
  select p_student, st.track_id, v_from, p_level, v_title, me.id, me.full_name, v_added, v_removed + v_reverted + v_reset,
         cardinality(v_skip), p_reset_submitted
    from public.profiles me where me.id = (select auth.uid());

  perform public._audit('progress.place', p_student, jsonb_build_object(
    'level', p_level, 'from_level', v_from, 'completed', v_added, 'taken_back', v_removed,
    'back_to_review', v_reverted, 'reset', v_reset, 'left_open', cardinality(v_skip)));
  perform public._notify(p_student, 'level',
    case when coalesce(v_prev, v_from, 0) > p_level then '↩️ Your trainer moved you to Level ' || p_level
         else '🚀 Your trainer moved you to Level ' || p_level end,
    coalesce('Level ' || p_level || ': ' || v_title || '. ', '') ||
    case when p_level > 1 then 'Earlier levels count as done.' else 'You start from the beginning.' end,
    '/app', 'placement');

  return jsonb_build_object('level', p_level, 'from_level', v_from, 'completed', v_added,
                            'taken_back', v_removed, 'back_to_review', v_reverted, 'reset', v_reset);
end;
$$;

revoke all on function public.admin_set_level(uuid, int, text[], boolean) from public, anon;
grant execute on function public.admin_set_level(uuid, int, text[], boolean) to authenticated;

-- ---------------------------------------------------------------- overview: placement is not activity
create or replace function public.admin_overview()
 RETURNS TABLE(id uuid, email text, full_name text, role text, track_id text, batch text, is_active boolean, created_at timestamp with time zone, last_seen_at timestamp with time zone, done_ids text[], pending_count integer, changes_count integer, last_activity timestamp with time zone, touches_7d integer, replies_7d integer, outreach_days_7d integer, permissions text[], batches text[], avatar_version integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_ids uuid[] := public._my_student_ids();
begin
  if not public.is_admin() then raise exception 'Only trainers can view the overview.'; end if;
  return query
  select p.id, p.email, p.full_name, p.role, p.track_id, p.batch, p.is_active, p.created_at, p.last_seen_at,
         coalesce(tp.done_ids, '{}'::text[]), coalesce(tp.pending_count, 0), coalesce(tp.changes_count, 0),
         greatest(tp.last_activity, ol.last_activity),
         coalesce(ol.touches, 0), coalesce(ol.replies, 0), coalesce(ol.days, 0),
         p.permissions, case when p.role = 'admin' then p.batches end, p.avatar_version
    from public.profiles p
    left join lateral (
      select array_agg(t.task_id) filter (where t.status in ('done', 'approved')) as done_ids,
             (count(*) filter (where t.status = 'submitted'))::int as pending_count,
             (count(*) filter (where t.status = 'changes_requested'))::int as changes_count,
             max(t.updated_at) filter (where t.source is null) as last_activity
        from public.task_progress t where t.student_id = p.id
    ) tp on true
    left join lateral (
      select sum(o.linkedin_requests + o.linkedin_dms + o.social_dms + o.emails + o.followups + o.proposals)::int as touches,
             sum(o.replies)::int as replies, count(*)::int as days, max(o.updated_at) as last_activity
        from public.outreach_logs o where o.student_id = p.id and o.day > current_date - 7
    ) ol on true
   where p.role <> 'student' or p.id = any (v_ids)
   order by p.role, p.full_name;
end;
$function$;

-- ---------------------------------------------------------------- schedules: streak + stuck ignore placement
create or replace function public.run_schedules()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s          public.app_settings;
  b          public.batch_schedules;
  v_now      timestamp := public.pk_now();
  v_today    date := v_now::date;
  v_last     timestamptz;
  v_label    text;
  r          record;
  v_present  int;
  v_total    int;
  v_absent   text[];
  v_stuck    text[];
  v_names    text[];
begin
  select * into s from public.app_settings where id = 1;
  if s.vapid_public_key is null then return; end if;

  for b in select * from public.batch_schedules order by batch loop
    continue when not (extract(isodow from v_today)::int = any (b.att_days));
    v_label := case b.batch when 'boys' then 'Boys' else 'Girls' end;

    -- Two reminders to students of this batch with no record today (approved leave already has a row).
    if s.att_lat is not null and b.remind_1 is not null
       and v_now::time >= b.remind_1 and v_now::time < b.remind_1 + interval '10 minutes'
       and public._claim_slot('attendance:' || b.batch, v_today::text) then
      perform public._notify(p.id, 'attendance', '📍 Mark your attendance',
          'Attendance is open' || coalesce(' until ' || public._fmt_time(b.att_end), '') ||
          coalesce('. Mark by ' || public._fmt_time(b.att_late_after) || ' to be on time', '') || '.', '/app', 'attendance')
        from public.profiles p
       where p.role = 'student' and p.is_active and p.batch = b.batch
         and not exists (select 1 from public.attendance a where a.student_id = p.id and a.day = v_today);
    end if;
    if s.att_lat is not null and b.remind_2 is not null
       and v_now::time >= b.remind_2 and v_now::time < b.remind_2 + interval '10 minutes'
       and public._claim_slot('attendance2:' || b.batch, v_today::text) then
      perform public._notify(p.id, 'attendance', '⏰ You have not marked attendance yet',
          case when b.att_late_after > v_now::time then 'After ' || public._fmt_time(b.att_late_after) || ' it counts as late. ' else '' end ||
          'Open the app at the center and tap Mark attendance.', '/app', 'attendance')
        from public.profiles p
       where p.role = 'student' and p.is_active and p.batch = b.batch
         and not exists (select 1 from public.attendance a where a.student_id = p.id and a.day = v_today);
    end if;

    -- When this batch's window closes, everyone in it without a record is stored as absent.
    if s.att_lat is not null and b.att_end is not null and public._due(b.att_end)
       and public._claim_slot('close:' || b.batch, v_today::text) then
      insert into public.attendance (student_id, day, status, source, marked_at, note)
      select p.id, v_today, 'absent', 'manual', now(), 'Not marked'
        from public.profiles p
       where p.role = 'student' and p.is_active and p.batch = b.batch
         and (p.created_at at time zone 'Asia/Karachi')::date <= v_today
         and (s.att_since is null or s.att_since <= v_today)
      on conflict (student_id, day) do nothing;
    end if;

    -- Daily summary 15 minutes after this batch closes, to trainers who look after it.
    if public._due(coalesce(b.att_end, time '17:00') + interval '15 minutes')
       and public._claim_slot('summary:' || b.batch, v_today::text) then
      for r in select x as id from public._staff_with('attendance') x loop
        select count(*) filter (where a.status in ('present', 'late'))::int, count(*)::int,
               array_agg(p.full_name order by p.full_name) filter (where a.status is null or a.status = 'absent')
          into v_present, v_total, v_absent
          from public.profiles p left join public.attendance a on a.student_id = p.id and a.day = v_today
         where p.role = 'student' and p.is_active and p.batch = b.batch and public._scope_ok(r.id, p.id);
        select array_agg(p.full_name order by p.full_name) into v_stuck
          from public.profiles p
         where p.role = 'student' and p.is_active and p.batch = b.batch and p.created_at < now() - interval '3 days'
           and public._scope_ok(r.id, p.id)
           and coalesce(greatest(
                 (select max(t.updated_at) from public.task_progress t where t.student_id = p.id and t.source is null),
                 (select max(o.updated_at) from public.outreach_logs o where o.student_id = p.id)
               ), '-infinity'::timestamptz) < now() - interval '3 days';
        if v_total > 0 then
          perform public._notify(r.id, 'summary', '📋 ' || v_label || ' today: ' || v_present || '/' || v_total || ' present',
              case when s.att_lat is not null then 'Absent: ' || public._names(v_absent) || '. ' else '' end ||
              'Stuck 3+ days: ' || public._names(v_stuck) || '.', '/admin/attendance', 'summary:' || b.batch);
        end if;
      end loop;
    end if;
  end loop;

  if public._due(time '20:00') and public._claim_slot('streak', v_today::text) then
    for r in
      with act as (
        select student_id, (updated_at at time zone 'Asia/Karachi')::date as d from public.task_progress where source is null
        union
        select student_id, day from public.outreach_logs
      ),
      runs as (
        select student_id, d, d - (row_number() over (partition by student_id order by d))::int as grp
          from act where d < v_today
      )
      select p.id, count(*)::int as n
        from public.profiles p join runs on runs.student_id = p.id
       where p.role = 'student' and p.is_active
         and not exists (select 1 from act where act.student_id = p.id and act.d = v_today)
         and runs.grp = (select r2.grp from runs r2 where r2.student_id = p.id and r2.d = v_today - 1)
       group by p.id
    loop
      perform public._notify(r.id, 'streak', '🔥 Your ' || r.n || '-day streak ends tonight',
        'Tick one task or log your outreach before midnight to keep it alive.', '/app', 'streak');
    end loop;
  end if;

  -- Hourly digest of new submissions, per trainer: only students in their batches.
  if v_now::time between time '08:00' and time '22:00'
     and public._claim_slot('submissions', to_char(v_now, 'YYYY-MM-DD HH24')) then
    select max(ran_at) into v_last from public.schedule_log
     where job = 'submissions' and slot <> to_char(v_now, 'YYYY-MM-DD HH24');
    for r in select x as id from public._staff_with('review') x loop
      select count(*)::int, array_agg(distinct p.full_name) into v_total, v_names
        from public.task_progress t join public.profiles p on p.id = t.student_id
       where t.status = 'submitted' and t.updated_at > coalesce(v_last, now() - interval '1 hour')
         and public._scope_ok(r.id, t.student_id);
      if v_total > 0 then
        select count(*)::int into v_present from public.task_progress t
         where t.status = 'submitted' and public._scope_ok(r.id, t.student_id);
        perform public._notify(r.id, 'submissions',
            '📥 ' || v_total || ' new submission' || case when v_total > 1 then 's' else '' end || ' to review',
            'From ' || public._names(v_names, 3) || '. ' || v_present || ' waiting in total.', '/admin/review', 'submissions');
      end if;
    end loop;
  end if;

  if exists (select 1 from public.notification_queue where sent_at is null and created_at < now() - interval '2 minutes') then
    perform public._kick_push();
  end if;
  delete from public.notification_queue where created_at < now() - interval '14 days';
  delete from public.schedule_log where ran_at < now() - interval '30 days';
  if extract(hour from v_now) = 3 and extract(minute from v_now) < 5 then perform public._audit_trim(); end if;
end;
$$;

-- ---------------------------------------------------------------- reports: placement shown, not counted as done this month
drop function if exists public.report_summary(date, date);
create or replace function public.report_summary(p_from date, p_to date)
returns table (
  id uuid,
  tasks_done int, reviews_ok int, reviews_changes int,
  att_present int, att_late int, att_absent int, att_leave int, leave_requests int,
  touches int, replies int, calls int, clients int, outreach_days int,
  ai_approve int, ai_changes int, placed_level int
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[] := public._my_student_ids();
  v_from_ts timestamptz := (p_from::timestamp at time zone 'Asia/Karachi');
  v_to_ts timestamptz := ((p_to + 1)::timestamp at time zone 'Asia/Karachi');
begin
  if not public.is_admin() then raise exception 'Only trainers can view reports.'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 366 then
    raise exception 'Pick a period of one year or less.';
  end if;
  perform public._rate_limit('report', 300, interval '1 hour');
  return query
  select p.id,
         coalesce(tp.done, 0), coalesce(tp.ok, 0), coalesce(tp.changes, 0),
         st.present, st.late, st.absent, st.leave,
         coalesce(lr.n, 0),
         coalesce(ol.touches, 0), coalesce(ol.replies, 0), coalesce(ol.calls, 0), coalesce(ol.clients, 0), coalesce(ol.days, 0),
         coalesce(ai.ok, 0), coalesce(ai.changes, 0),
         (select pl.level_no from public.placements pl where pl.student_id = p.id order by pl.created_at desc limit 1)
    from public.profiles p
    cross join lateral public._att_stats(p.id, (p.created_at at time zone 'Asia/Karachi')::date, p_from, p_to) st
    left join lateral (
      select (count(*) filter (where t.status in ('done', 'approved') and t.source is null and t.updated_at >= v_from_ts and t.updated_at < v_to_ts))::int as done,
             (count(*) filter (where t.status = 'approved' and t.reviewed_at >= v_from_ts and t.reviewed_at < v_to_ts))::int as ok,
             (count(*) filter (where t.status = 'changes_requested' and t.reviewed_at >= v_from_ts and t.reviewed_at < v_to_ts))::int as changes
        from public.task_progress t where t.student_id = p.id
    ) tp on true
    left join lateral (
      select count(*)::int as n from public.leave_requests l
       where l.student_id = p.id and l.day_from <= p_to and l.day_to >= p_from and l.status <> 'cancelled'
    ) lr on true
    left join lateral (
      select sum(o.linkedin_requests + o.linkedin_dms + o.social_dms + o.emails + o.followups + o.proposals)::int as touches,
             sum(o.replies)::int as replies, sum(o.calls)::int as calls, sum(o.clients)::int as clients, count(*)::int as days
        from public.outreach_logs o where o.student_id = p.id and o.day between p_from and p_to
    ) ol on true
    left join lateral (
      select (count(*) filter (where r.decision = 'approve'))::int as ok,
             (count(*) filter (where r.decision = 'changes'))::int as changes
        from public.ai_reviews r
       where r.student_id = p.id and r.status = 'done' and r.created_at >= v_from_ts and r.created_at < v_to_ts
    ) ai on true
   where p.role = 'student' and p.id = any (v_ids);
end;
$$;

create or replace function public.report_student(p_student uuid, p_from date, p_to date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from_ts timestamptz := (p_from::timestamp at time zone 'Asia/Karachi');
  v_to_ts timestamptz := ((p_to + 1)::timestamp at time zone 'Asia/Karachi');
  v_joined date;
  v jsonb;
begin
  if not public.is_admin() or not public._staff_can_see(p_student) then
    raise exception 'You cannot view this student.';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 366 then
    raise exception 'Pick a period of one year or less.';
  end if;
  perform public._rate_limit('report', 300, interval '1 hour');
  select (created_at at time zone 'Asia/Karachi')::date into v_joined from public.profiles where id = p_student;

  select jsonb_build_object(
    'attendance', (select to_jsonb(st) from public._att_stats(p_student, v_joined, p_from, p_to) st),
    'att_days', coalesce((
      select jsonb_agg(jsonb_build_object('day', a.day, 'status', a.status, 'source', a.source, 'note', a.note) order by a.day)
        from public.attendance a where a.student_id = p_student and a.day between p_from and p_to
         and a.status in ('late', 'absent', 'leave')), '[]'),
    'leaves', coalesce((
      select jsonb_agg(jsonb_build_object('day_from', l.day_from, 'day_to', l.day_to, 'reason', l.reason,
                                          'status', l.status, 'note', l.decision_note) order by l.day_from)
        from public.leave_requests l
       where l.student_id = p_student and l.day_from <= p_to and l.day_to >= p_from and l.status <> 'cancelled'), '[]'),
    'reviews', coalesce((
      select jsonb_agg(jsonb_build_object('task_id', t.task_id, 'status', t.status, 'feedback', t.feedback,
                                          'reviewed_at', t.reviewed_at, 'by', coalesce(rv.full_name, case when t.feedback like '🤖%' then 'AI reviewer' end))
                       order by t.reviewed_at desc)
        from public.task_progress t left join public.profiles rv on rv.id = t.reviewed_by
       where t.student_id = p_student and t.reviewed_at >= v_from_ts and t.reviewed_at < v_to_ts), '[]'),
    'outreach', (
      select jsonb_build_object(
               'days', count(*),
               'linkedin', coalesce(sum(o.linkedin_requests + o.linkedin_dms), 0),
               'dms', coalesce(sum(o.social_dms), 0), 'emails', coalesce(sum(o.emails), 0),
               'followups', coalesce(sum(o.followups), 0), 'proposals', coalesce(sum(o.proposals), 0),
               'replies', coalesce(sum(o.replies), 0), 'calls', coalesce(sum(o.calls), 0),
               'clients', coalesce(sum(o.clients), 0))
        from public.outreach_logs o where o.student_id = p_student and o.day between p_from and p_to),
    'placements', coalesce((
      select jsonb_agg(jsonb_build_object('level_no', pl.level_no, 'level_title', pl.level_title, 'from_level', pl.from_level,
                                          'by', pl.placed_by_name, 'at', pl.created_at, 'added', pl.added, 'removed', pl.removed)
                       order by pl.created_at desc)
        from public.placements pl where pl.student_id = p_student), '[]'),
    'ai', coalesce((
      select jsonb_agg(x order by x->>'at' desc) from (
        select jsonb_build_object('task_id', r.task_id, 'decision', r.decision, 'confidence', round(r.confidence::numeric, 2),
                                  'feedback', r.feedback, 'reasoning', r.reasoning, 'flags', r.flags,
                                  'applied', r.applied, 'at', r.created_at) as x
          from public.ai_reviews r
         where r.student_id = p_student and r.status = 'done' and r.created_at >= v_from_ts and r.created_at < v_to_ts
         order by r.created_at desc limit 40) q), '[]')
  ) into v;
  return v;
end;
$$;

revoke all on function public.report_summary(date, date) from public, anon;
grant execute on function public.report_summary(date, date) to authenticated;
revoke all on function public.run_schedules() from public, anon, authenticated;
revoke all on function public.task_progress_guard() from public, anon, authenticated;
revoke all on function public.ai_on_progress() from public, anon, authenticated;
