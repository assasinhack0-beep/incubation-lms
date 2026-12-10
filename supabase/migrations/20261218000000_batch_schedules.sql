-- =====================================================================
-- Incubation LMS — attendance timings PER BATCH (change to item 1).
-- Boys 15:00–21:00, late after 15:20, reminders 15:00 + 15:10; Girls 09:00–15:00, late after 09:20,
-- reminders 09:00 + 09:10; both Mon–Thu, Pakistan time. These are only the first-run values: admins edit
-- them in Settings (each admin only for their own batch; the super admin for both).
-- The location (place, lat/lng, radius) and "counted since" stay shared in app_settings.
-- app_settings.att_start / att_end / att_late_after / att_days are no longer used (kept so an older app
-- version keeps loading during the deploy).
-- Paste into Supabase → SQL Editor → Run. Safe to re-run.
-- =====================================================================

create table if not exists public.batch_schedules (
  batch          text primary key check (batch in ('boys', 'girls')),
  att_days       int[] not null default '{1,2,3,4}',
  att_start      time,
  att_end        time,
  att_late_after time,
  remind_1       time,
  remind_2       time,
  updated_at     timestamptz not null default now(),
  updated_by     uuid references public.profiles (id) on delete set null,
  check (cardinality(att_days) between 1 and 7 and att_days <@ '{1,2,3,4,5,6,7}'),
  check (att_start is null or att_end is null or att_start < att_end),
  check (att_late_after is null or ((att_start is null or att_late_after >= att_start) and (att_end is null or att_late_after <= att_end))),
  check (remind_1 is null or ((att_start is null or remind_1 >= att_start) and (att_end is null or remind_1 < att_end))),
  check (remind_2 is null or ((att_start is null or remind_2 >= att_start) and (att_end is null or remind_2 < att_end)))
);
create index if not exists batch_schedules_by_idx on public.batch_schedules (updated_by);

insert into public.batch_schedules (batch, att_days, att_start, att_end, att_late_after, remind_1, remind_2) values
  ('boys',  '{1,2,3,4}', '15:00', '21:00', '15:20', '15:00', '15:10'),
  ('girls', '{1,2,3,4}', '09:00', '15:00', '09:20', '09:00', '09:10')
on conflict (batch) do nothing;

alter table public.batch_schedules enable row level security;
drop policy if exists "schedules: signed-in read" on public.batch_schedules;
create policy "schedules: signed-in read" on public.batch_schedules for select to authenticated using (true);
drop policy if exists "schedules: settings staff update own batch" on public.batch_schedules;
create policy "schedules: settings staff update own batch" on public.batch_schedules for update to authenticated
  using ((select public.has_perm('settings')) and batch = any ((select public._my_batches())::text[]))
  with check ((select public.has_perm('settings')) and batch = any ((select public._my_batches())::text[]));
revoke all on public.batch_schedules from anon, authenticated;
grant select on public.batch_schedules to authenticated;
grant update (att_days, att_start, att_end, att_late_after, remind_1, remind_2) on public.batch_schedules to authenticated;

create or replace function public.batch_schedules_touch()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  if new.updated_by is not null then
    perform public._audit('settings.schedule', null, jsonb_build_object(
      'batch', new.batch,
      'days', to_jsonb(new.att_days),
      'hours', concat_ws('–', to_char(new.att_start, 'HH24:MI'), to_char(new.att_end, 'HH24:MI')),
      'late_after', to_char(new.att_late_after, 'HH24:MI'),
      'reminders', concat_ws(', ', to_char(new.remind_1, 'HH24:MI'), to_char(new.remind_2, 'HH24:MI'))));
  end if;
  return new;
end;
$$;
drop trigger if exists batch_schedules_touch on public.batch_schedules;
create trigger batch_schedules_touch before update on public.batch_schedules
  for each row execute function public.batch_schedules_touch();

comment on column public.app_settings.att_start is 'Unused since 20261218: see batch_schedules.';
comment on column public.app_settings.att_end is 'Unused since 20261218: see batch_schedules.';
comment on column public.app_settings.att_late_after is 'Unused since 20261218: see batch_schedules.';
comment on column public.app_settings.att_days is 'Unused since 20261218: see batch_schedules.';

-- ---------------------------------------------------------------- app_config: my schedule + the ones I look after
create or replace function public._sched_json(b public.batch_schedules)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'att_days', to_jsonb(b.att_days),
    'att_start', to_char(b.att_start, 'HH24:MI'),
    'att_end', to_char(b.att_end, 'HH24:MI'),
    'att_late_after', to_char(b.att_late_after, 'HH24:MI'),
    'remind_1', to_char(b.remind_1, 'HH24:MI'),
    'remind_2', to_char(b.remind_2, 'HH24:MI'))
$$;

-- Students get their own batch's times at the top level (as before). Staff get every batch they look after
-- in "schedules"; the top-level times are empty for them.
create or replace function public.app_config()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select p.role, p.batch from public.profiles p where p.id = (select auth.uid())),
  mine as (select b.* from public.batch_schedules b, me where me.role = 'student' and b.batch = me.batch)
  select jsonb_build_object(
    'att_configured', s.att_lat is not null,
    'att_place', s.att_place,
    'att_radius_m', s.att_radius_m,
    'att_start', (select to_char(att_start, 'HH24:MI') from mine),
    'att_end', (select to_char(att_end, 'HH24:MI') from mine),
    'att_late_after', (select to_char(att_late_after, 'HH24:MI') from mine),
    'att_days', coalesce((select to_jsonb(att_days) from mine), '[]'::jsonb),
    'schedules', coalesce((
      select jsonb_object_agg(b.batch, public._sched_json(b))
        from public.batch_schedules b, me
       where (me.role = 'student' and b.batch = me.batch)
          or (me.role <> 'student' and b.batch = any (public._my_batches()))), '{}'::jsonb),
    'att_since', s.att_since,
    'vapid_public_key', s.vapid_public_key,
    'today', public.pk_today()
  )
  from public.app_settings s
  where s.id = 1 and (select auth.uid()) is not null;
$$;

-- ---------------------------------------------------------------- marking: the student's batch decides
create or replace function public.mark_attendance(p_lat double precision, p_lng double precision, p_accuracy double precision)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me     public.profiles;
  s      public.app_settings;
  b      public.batch_schedules;
  v_now  timestamp := public.pk_now();
  v_day  date := v_now::date;
  v_dist double precision;
  v_row  public.attendance;
begin
  perform public._rate_limit('mark_attendance', 12, interval '10 minutes');
  select * into me from public.profiles where id = (select auth.uid());
  if me.id is null or not me.is_active then raise exception 'Your account is not active.'; end if;
  if me.role <> 'student' then raise exception 'Only students mark attendance.'; end if;

  select * into s from public.app_settings where id = 1;
  if s.att_lat is null then raise exception 'Attendance is not set up yet. Ask your trainer to set the location.'; end if;
  select * into b from public.batch_schedules where batch = me.batch;
  if b.batch is null then raise exception 'You are not in a batch yet. Ask your trainer to add you to Boys or Girls.'; end if;
  if not (extract(isodow from v_day)::int = any (b.att_days)) then
    raise exception 'There is no class today (%), so attendance is closed.', to_char(v_day, 'FMDay');
  end if;
  if b.att_start is not null and v_now::time < b.att_start then
    raise exception 'Attendance opens at %.', public._fmt_time(b.att_start);
  end if;
  if b.att_end is not null and v_now::time > b.att_end then
    raise exception 'Attendance closed at % today.', public._fmt_time(b.att_end);
  end if;

  select * into v_row from public.attendance where student_id = me.id and day = v_day;
  if v_row.student_id is not null then
    if v_row.status in ('present', 'late') then
      raise exception 'Already marked today at %.', to_char(v_row.marked_at at time zone 'Asia/Karachi', 'FMHH12:MI AM');
    end if;
    if v_row.status = 'leave' then raise exception 'You are on approved leave today.'; end if;
    raise exception 'Your trainer already recorded today as "%".', v_row.status;
  end if;

  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Could not read your location. Please try again.';
  end if;
  if p_accuracy is null or p_accuracy <= 0 or p_accuracy > s.att_radius_m then
    raise exception 'Your GPS is not accurate enough (±% m, needs ±% m or better). Turn on precise location, go near a window or outside, and try again.',
      coalesce(round(p_accuracy)::text, '?'), s.att_radius_m;
  end if;

  v_dist := 2 * 6371000 * asin(sqrt(
      power(sin(radians(p_lat - s.att_lat) / 2), 2)
    + cos(radians(s.att_lat)) * cos(radians(p_lat)) * power(sin(radians(p_lng - s.att_lng) / 2), 2)
  ));
  if v_dist > s.att_radius_m then
    raise exception 'You are % m away from %. Come within % m to mark attendance.',
      round(v_dist), coalesce(nullif(s.att_place, ''), 'the center'), s.att_radius_m;
  end if;

  insert into public.attendance (student_id, day, status, source, marked_at, distance_m, accuracy_m)
  values (me.id, v_day,
          case when b.att_late_after is not null and v_now::time > b.att_late_after then 'late' else 'present' end,
          'gps', now(), round(v_dist), round(p_accuracy))
  returning * into v_row;

  return jsonb_build_object('day', v_row.day, 'status', v_row.status, 'marked_at', v_row.marked_at,
                            'distance_m', v_row.distance_m, 'accuracy_m', v_row.accuracy_m);
end;
$$;

-- ---------------------------------------------------------------- leave: class days of the student's batch
create or replace function public.decide_leave(p_id bigint, p_approve boolean, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r      public.leave_requests;
  v_days int[];
  v_n    int := 0;
begin
  perform public._rate_limit('decide_leave', 200, interval '1 hour');
  if not public.has_perm('attendance') then raise exception 'You do not have permission to manage attendance.'; end if;
  select * into r from public.leave_requests where id = p_id for update;
  if r.id is null or not public._staff_can_see(r.student_id) then raise exception 'Request not found.'; end if;
  if r.status <> 'pending' then raise exception 'This request was already %.', r.status; end if;
  if not p_approve and char_length(btrim(coalesce(p_note, ''))) = 0 then
    raise exception 'Tell the student why the leave is not approved.';
  end if;

  update public.leave_requests
     set status = case when p_approve then 'approved' else 'rejected' end,
         decided_by = (select auth.uid()), decided_at = now(), decision_note = nullif(left(btrim(p_note), 300), '')
   where id = p_id;

  if p_approve then
    select b.att_days into v_days
      from public.profiles p join public.batch_schedules b on b.batch = p.batch where p.id = r.student_id;
    -- Class days in the range become 'leave'. Days the student actually attended stay as they are.
    insert into public.attendance (student_id, day, status, source, marked_at, note, marked_by)
    select r.student_id, d::date, 'leave', 'manual', now(), left('Leave: ' || r.reason, 300), (select auth.uid())
      from generate_series(r.day_from, r.day_to, interval '1 day') d
     where extract(isodow from d)::int = any (coalesce(v_days, '{1,2,3,4,5,6,7}'))
    on conflict (student_id, day) do update
      set status = 'leave', source = 'manual', note = excluded.note, marked_by = excluded.marked_by
      where public.attendance.status = 'absent';
    get diagnostics v_n = row_count;
  end if;

  perform public._notify(r.student_id, 'leave',
      case when p_approve then '✅ Leave approved' else '❌ Leave not approved' end,
      public._leave_days_text(r.day_from, r.day_to) || coalesce('. ' || nullif(btrim(p_note), ''), '.'), '/app', 'leave:' || r.id);
  perform public._audit(case when p_approve then 'leave.approve' else 'leave.reject' end, r.student_id,
      jsonb_build_object('from', r.day_from, 'to', r.day_to, 'reason', r.reason, 'note', nullif(btrim(p_note), ''), 'days', v_n));
end;
$$;

-- ---------------------------------------------------------------- reports: class days of the student's batch
create or replace function public._att_stats(p_student uuid, p_joined date, p_from date, p_to date)
returns table (present int, late int, absent int, leave int)
language sql
stable
security definer
set search_path = ''
as $$
  with s as (
    select a.att_since, coalesce(b.att_days, '{}'::int[]) as att_days
      from public.app_settings a
      left join public.profiles p on p.id = p_student
      left join public.batch_schedules b on b.batch = p.batch
     where a.id = 1),
  t as (select (public.pk_now())::date as today),
  days as (
    select d::date as day
      from t, generate_series(p_from, least(p_to, t.today), interval '1 day') d
  ),
  k as (
    select case
             when a.status is not null then a.status
             when s.att_since is null or d.day < greatest(s.att_since, p_joined) then 'before'
             when not (extract(isodow from d.day)::int = any (s.att_days)) then 'off'
             when d.day = t.today then 'open'
             else 'absent'
           end as kind
      from days d cross join s cross join t
      left join public.attendance a on a.student_id = p_student and a.day = d.day
  )
  select (count(*) filter (where kind in ('present', 'late')))::int,
         (count(*) filter (where kind = 'late'))::int,
         (count(*) filter (where kind = 'absent'))::int,
         (count(*) filter (where kind = 'leave'))::int
    from k
$$;

-- ---------------------------------------------------------------- schedules: reminders, auto-absent, summary per batch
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
                 (select max(t.updated_at) from public.task_progress t where t.student_id = p.id),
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
        select student_id, (updated_at at time zone 'Asia/Karachi')::date as d from public.task_progress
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

revoke all on function public.batch_schedules_touch() from public, anon, authenticated;
revoke all on function public._sched_json(public.batch_schedules) from public, anon, authenticated;
revoke all on function public._att_stats(uuid, date, date, date) from public, anon, authenticated;
revoke all on function public.run_schedules() from public, anon, authenticated;
