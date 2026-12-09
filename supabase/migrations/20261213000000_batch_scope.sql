-- =====================================================================
-- Incubation LMS — Batch-scoped trainers.
-- The super admin assigns each trainer (admin) to Boys, Girls or both. A trainer sees and acts on
-- students of their batches only: enforced here in RLS and in every RPC. The super admin sees all.
-- Students without a batch are visible to trainers who cover both batches.
-- Paste this whole file into Supabase → SQL Editor → Run. Safe to re-run. Needs the four earlier migrations.
-- =====================================================================

-- ---------------------------------------------------------------- column
-- Existing trainers keep seeing everyone (both batches) until the super admin narrows them.
alter table public.profiles add column if not exists batches text[] not null default '{boys,girls}';
alter table public.profiles drop constraint if exists profiles_batches_check;
alter table public.profiles add constraint profiles_batches_check
  check (cardinality(batches) between 1 and 2 and batches <@ array['boys', 'girls']);

-- ---------------------------------------------------------------- scope helpers
-- Can staff member p_staff see student p_student?
create or replace function public._scope_ok(p_staff uuid, p_student uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles me join public.profiles s on s.id = p_student
     where me.id = p_staff and me.is_active and s.role = 'student'
       and (me.role = 'super_admin'
            or (me.role = 'admin' and (s.batch = any (me.batches)
                                       or (s.batch is null and me.batches @> array['boys', 'girls'])))))
$$;

-- The batches I look after (super admin: both). Empty for students.
create or replace function public._my_batches()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select case when role = 'super_admin' then array['boys', 'girls'] else batches end
                     from public.profiles
                    where id = (select auth.uid()) and is_active and role in ('admin', 'super_admin')), '{}')
$$;

create or replace function public._my_full_scope()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select public._my_batches() @> array['boys', 'girls'] $$;

-- Every student I may see, as one array. RLS policies use it inside (select ...) so Postgres
-- computes it once per query instead of once per row.
create or replace function public._my_student_ids()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(s.id), '{}')
    from public.profiles me join public.profiles s on s.role = 'student'
   where me.id = (select auth.uid()) and me.is_active
     and (me.role = 'super_admin'
          or (me.role = 'admin' and (s.batch = any (me.batches)
                                     or (s.batch is null and me.batches @> array['boys', 'girls']))))
$$;

create or replace function public._staff_can_see(p_student uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select public._scope_ok((select auth.uid()), p_student) $$;

-- Staff with a permission who look after this student (notifications).
create or replace function public._staff_for(p_perm text, p_student uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$ select x from public._staff_with(p_perm) x where public._scope_ok(x, p_student) $$;

-- ---------------------------------------------------------------- RLS
drop policy if exists "profiles: read own or admin" on public.profiles;
create policy "profiles: read own or admin" on public.profiles
  for select to authenticated
  using (id = (select auth.uid())
         or ((select public.is_admin()) and role <> 'student')
         or id = any ((select public._my_student_ids())::uuid[]));

drop policy if exists "progress: read own or admin" on public.task_progress;
create policy "progress: read own or admin" on public.task_progress
  for select to authenticated
  using (student_id = (select auth.uid()) or student_id = any ((select public._my_student_ids())::uuid[]));

drop policy if exists "progress: student writes own" on public.task_progress;
create policy "progress: student writes own" on public.task_progress
  for insert to authenticated
  with check ((student_id = (select auth.uid()) and (select public.is_active_member()))
              or student_id = any ((select public._my_student_ids())::uuid[]));

drop policy if exists "progress: update own or admin" on public.task_progress;
create policy "progress: update own or admin" on public.task_progress
  for update to authenticated
  using (student_id = (select auth.uid()) or student_id = any ((select public._my_student_ids())::uuid[]))
  with check ((student_id = (select auth.uid()) and (select public.is_active_member()))
              or student_id = any ((select public._my_student_ids())::uuid[]));

drop policy if exists "progress: delete own unapproved or admin" on public.task_progress;
create policy "progress: delete own unapproved or admin" on public.task_progress
  for delete to authenticated
  using ((student_id = (select auth.uid()) and status in ('done', 'submitted'))
         or ((select public.has_perm('review')) and student_id = any ((select public._my_student_ids())::uuid[])));

drop policy if exists "outreach: read own or admin" on public.outreach_logs;
create policy "outreach: read own or admin" on public.outreach_logs
  for select to authenticated
  using (student_id = (select auth.uid()) or student_id = any ((select public._my_student_ids())::uuid[]));

drop policy if exists "attendance: read own or admin" on public.attendance;
create policy "attendance: read own or admin" on public.attendance
  for select to authenticated
  using (student_id = (select auth.uid()) or student_id = any ((select public._my_student_ids())::uuid[]));

drop policy if exists "leave: read own or staff" on public.leave_requests;
create policy "leave: read own or staff" on public.leave_requests
  for select to authenticated
  using (student_id = (select auth.uid()) or student_id = any ((select public._my_student_ids())::uuid[]));

-- Announcements: staff see everything their students can see. A trainer covering one batch
-- may only post to (and delete posts for) that batch.
drop policy if exists "announcements: read relevant" on public.announcements;
create policy "announcements: read relevant" on public.announcements
  for select to authenticated
  using (
    audience = 'all'
    or ((select public.is_admin()) and (audience = 'track' or audience_value = any ((select public._my_batches())::text[])))
    or (audience = 'batch' and audience_value = (select p.batch from public.profiles p where p.id = (select auth.uid())))
    or (audience = 'track' and audience_value = (select p.track_id from public.profiles p where p.id = (select auth.uid())))
  );

drop policy if exists "announcements: admins write" on public.announcements;
create policy "announcements: admins write" on public.announcements
  for insert to authenticated
  with check ((select public.has_perm('announcements')) and created_by = (select auth.uid())
              and ((select public._my_full_scope()) or (audience = 'batch' and audience_value = any ((select public._my_batches())::text[]))));

drop policy if exists "announcements: admins delete" on public.announcements;
create policy "announcements: admins delete" on public.announcements
  for delete to authenticated
  using ((select public.has_perm('announcements'))
         and ((select public._my_full_scope()) or (audience = 'batch' and audience_value = any ((select public._my_batches())::text[]))));

-- ---------------------------------------------------------------- reviews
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
  else
    if not public.has_perm('review') then raise exception 'You do not have permission to review work.'; end if;
    if not public._staff_can_see(new.student_id) then raise exception 'Student not found.'; end if;
    if new.status in ('approved', 'changes_requested')
       and (tg_op = 'INSERT' or new.status is distinct from old.status or new.feedback is distinct from old.feedback) then
      new.reviewed_by := (select auth.uid());
      new.reviewed_at := now();
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.admin_review(p_student uuid, p_task_id text, p_status text, p_feedback text, p_ctx jsonb default '{}'::jsonb)
returns public.task_progress
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_row public.task_progress;
  new_row public.task_progress;
  v_fb    text := nullif(btrim(p_feedback), '');
  v_task  text := coalesce(nullif(p_ctx->>'task_title', ''), 'your task');
  v_url   text := coalesce('/app/level/' || nullif(p_ctx->>'level_slug', ''), '/app');
  v_ids   text[];
  v_left  int;
begin
  if not public.has_perm('review') then raise exception 'You do not have permission to review work.'; end if;
  if not public._staff_can_see(p_student) then raise exception 'Student not found.'; end if;
  if p_status not in ('approved', 'changes_requested') then raise exception 'Unknown review status.'; end if;
  select * into old_row from public.task_progress where student_id = p_student and task_id = p_task_id for update;
  if old_row.student_id is null then raise exception 'This task was not submitted.'; end if;

  update public.task_progress set status = p_status, feedback = v_fb
   where student_id = p_student and task_id = p_task_id
  returning * into new_row;

  if p_status = 'approved' and old_row.status is distinct from 'approved' then
    perform public._notify(p_student, 'review', '✅ Approved: ' || v_task,
      coalesce('Trainer: "' || v_fb || '"', 'Nice work. Keep going!'), v_url, 'review:' || p_task_id);
  elsif p_status = 'changes_requested' and old_row.status is distinct from 'changes_requested' then
    perform public._notify(p_student, 'review', '✏️ Changes requested: ' || v_task,
      coalesce(v_fb, 'Open the task to see what to fix.'), v_url, 'review:' || p_task_id);
  elsif v_fb is distinct from old_row.feedback and v_fb is not null then
    perform public._notify(p_student, 'review', '💬 Trainer feedback: ' || v_task, v_fb, v_url, 'review:' || p_task_id);
  end if;

  if p_status = 'approved' and old_row.status not in ('done', 'approved') and jsonb_typeof(p_ctx->'level_task_ids') = 'array' then
    select array_agg(x) into v_ids from jsonb_array_elements_text(p_ctx->'level_task_ids') x;
    select count(*) into v_left from unnest(v_ids) t(id)
     where not exists (select 1 from public.task_progress tp
                        where tp.student_id = p_student and tp.task_id = t.id and tp.status in ('done', 'approved'));
    if v_left = 0 then
      if nullif(p_ctx->>'next_title', '') is not null then
        perform public._notify(p_student, 'level',
          '🔓 Level ' || (p_ctx->>'next_number') || ' unlocked: ' || (p_ctx->>'next_title'),
          'You finished Level ' || (p_ctx->>'level_number') || ' (' || (p_ctx->>'level_title') || '). On to the next one!',
          coalesce('/app/level/' || nullif(p_ctx->>'next_slug', ''), '/app'), 'review:' || p_task_id);
      else
        perform public._notify(p_student, 'level', '🏆 Roadmap complete!', 'You finished every level. Amazing work!', '/app', 'review:' || p_task_id);
      end if;
    end if;
  end if;
  return new_row;
end;
$$;

-- ---------------------------------------------------------------- people
-- Overview: staff rows plus the students in my scope. Now also returns each trainer's batches.
drop function if exists public.admin_overview();
create function public.admin_overview()
returns table (
  id uuid, email text, full_name text, role text, track_id text, batch text,
  is_active boolean, created_at timestamptz, last_seen_at timestamptz,
  done_ids text[], pending_count int, changes_count int,
  last_activity timestamptz, touches_7d int, replies_7d int, outreach_days_7d int,
  permissions text[], batches text[]
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_ids uuid[] := public._my_student_ids();
begin
  if not public.is_admin() then raise exception 'Only trainers can view the overview.'; end if;
  return query
  select p.id, p.email, p.full_name, p.role, p.track_id, p.batch, p.is_active, p.created_at, p.last_seen_at,
         coalesce(tp.done_ids, '{}'::text[]), coalesce(tp.pending_count, 0), coalesce(tp.changes_count, 0),
         greatest(tp.last_activity, ol.last_activity),
         coalesce(ol.touches, 0), coalesce(ol.replies, 0), coalesce(ol.days, 0),
         p.permissions, case when p.role = 'admin' then p.batches end
    from public.profiles p
    left join lateral (
      select array_agg(t.task_id) filter (where t.status in ('done', 'approved')) as done_ids,
             (count(*) filter (where t.status = 'submitted'))::int as pending_count,
             (count(*) filter (where t.status = 'changes_requested'))::int as changes_count,
             max(t.updated_at) as last_activity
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
$$;

-- A trainer may only put students into batches they look after.
create or replace function public._assert_batch_in_scope(p_batch text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public._my_full_scope() then return; end if;
  if p_batch is null or not (p_batch = any (public._my_batches())) then
    raise exception 'You can only manage students in your batch (%).', array_to_string(public._my_batches(), ', ');
  end if;
end;
$$;

drop function if exists public.admin_create_user(text, text, text, text, text, text, text[]);
create or replace function public.admin_create_user(
  p_email text, p_password text, p_full_name text,
  p_role text default 'student', p_track text default null, p_batch text default null,
  p_permissions text[] default '{}', p_batches text[] default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  if p_role = 'student' then
    if not public.has_perm('students.create') then raise exception 'You do not have permission to add students.'; end if;
    perform public._assert_batch_in_scope(p_batch);
  elsif not public.is_super_admin() then
    raise exception 'Only the super admin can add trainers or admins.';
  end if;
  v_id := public._create_auth_user(p_email, p_password, p_full_name, p_role, p_track, p_batch);
  if p_role = 'admin' then
    update public.profiles set permissions = coalesce(p_permissions, '{}'),
                               batches = coalesce(nullif(p_batches, '{}'), array['boys', 'girls'])
     where id = v_id;
  end if;
  perform public._audit('user.create', v_id, jsonb_build_object('role', p_role, 'email', lower(btrim(p_email)),
    'track', p_track, 'batch', p_batch, 'permissions', case when p_role = 'admin' then to_jsonb(p_permissions) end,
    'batches', case when p_role = 'admin' then to_jsonb(coalesce(nullif(p_batches, '{}'), array['boys', 'girls'])) end));
  return v_id;
end;
$$;

create or replace function public.admin_set_password(p_user_id uuid, p_password text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_role text;
begin
  select role into v_role from public.profiles where id = p_user_id;
  if v_role is null then raise exception 'User not found.'; end if;
  if v_role = 'student' then
    if not public.has_perm('passwords.reset') then raise exception 'You do not have permission to reset passwords.'; end if;
    if not public._staff_can_see(p_user_id) then raise exception 'User not found.'; end if;
  elsif not public.is_super_admin() then
    raise exception 'Only the super admin can reset a trainer''s password.';
  end if;
  if char_length(coalesce(p_password, '')) < 8 then raise exception 'Password must be at least 8 characters.'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now()
   where id = p_user_id;
  perform public._audit('user.password_reset', p_user_id);
end;
$$;

create or replace function public.admin_update_user(
  p_user_id uuid, p_full_name text, p_role text, p_track text, p_batch text, p_is_active boolean
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare old public.profiles;
begin
  select * into old from public.profiles where id = p_user_id;
  if old.id is null then raise exception 'User not found.'; end if;
  if p_role not in ('super_admin', 'admin', 'student') then raise exception 'Unknown role.'; end if;

  if old.role <> 'student' or p_role <> 'student' then
    if not public.is_super_admin() then raise exception 'Only the super admin can change trainers, admins or roles.'; end if;
    if p_user_id = (select auth.uid()) and (p_role <> 'super_admin' or not p_is_active) then
      raise exception 'You cannot demote or pause yourself.';
    end if;
    if old.role = 'super_admin' and (p_role <> 'super_admin' or not p_is_active) then
      perform public._assert_super_left(p_user_id);
    end if;
  else
    if not public.has_perm('students.edit') then raise exception 'You do not have permission to edit students.'; end if;
    if not public._staff_can_see(p_user_id) then raise exception 'User not found.'; end if;
    perform public._assert_batch_in_scope(p_batch);
  end if;

  if p_role = 'student' and p_track is null then raise exception 'Please assign a field (track) to the student.'; end if;
  update public.profiles
     set full_name = btrim(p_full_name),
         role = p_role,
         track_id = case when p_role = 'student' then p_track end,
         batch = case when p_role = 'student' then p_batch end,
         is_active = p_is_active,
         permissions = case when p_role = 'admin' then permissions else '{}' end
   where id = p_user_id;

  perform public._audit('user.update', p_user_id, jsonb_strip_nulls(jsonb_build_object(
    'name', case when old.full_name is distinct from btrim(p_full_name) then jsonb_build_array(old.full_name, btrim(p_full_name)) end,
    'role', case when old.role is distinct from p_role then jsonb_build_array(old.role, p_role) end,
    'track', case when old.track_id is distinct from p_track and p_role = 'student' then jsonb_build_array(old.track_id, p_track) end,
    'batch', case when old.batch is distinct from p_batch and p_role = 'student' then jsonb_build_array(old.batch, p_batch) end,
    'active', case when old.is_active is distinct from p_is_active then jsonb_build_array(old.is_active, p_is_active) end)));
end;
$$;

create or replace function public.admin_delete_user(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare old public.profiles;
begin
  select * into old from public.profiles where id = p_user_id;
  if old.id is null then raise exception 'User not found.'; end if;
  if p_user_id = (select auth.uid()) then raise exception 'You cannot delete yourself.'; end if;
  if old.role = 'student' then
    if not public.has_perm('students.delete') then raise exception 'You do not have permission to delete students.'; end if;
    if not public._staff_can_see(p_user_id) then raise exception 'User not found.'; end if;
  else
    if not public.is_super_admin() then raise exception 'Only the super admin can delete trainers or admins.'; end if;
    if old.role = 'super_admin' then perform public._assert_super_left(p_user_id); end if;
  end if;
  perform public._audit('user.delete', p_user_id, jsonb_build_object('name', old.full_name, 'email', old.email, 'role', old.role));
  delete from auth.users where id = p_user_id;
end;
$$;

create or replace function public.super_set_batches(p_user_id uuid, p_batches text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare old public.profiles;
begin
  if not public.is_super_admin() then raise exception 'Only the super admin can change a trainer''s batches.'; end if;
  select * into old from public.profiles where id = p_user_id;
  if old.id is null then raise exception 'User not found.'; end if;
  if old.role <> 'admin' then raise exception 'Batches apply to trainers (admins) only.'; end if;
  if coalesce(cardinality(p_batches), 0) = 0 then raise exception 'Pick at least one batch.'; end if;
  update public.profiles set batches = (select array_agg(distinct b order by b) from unnest(p_batches) b) where id = p_user_id;
  perform public._audit('user.batches', p_user_id, jsonb_build_object('from', to_jsonb(old.batches), 'to', to_jsonb(p_batches)));
end;
$$;

-- ---------------------------------------------------------------- schedules (scoped digests)
create or replace function public.run_schedules()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s          public.app_settings;
  v_now      timestamp := public.pk_now();
  v_today    date := v_now::date;
  v_workday  boolean;
  v_start    time;
  v_end      time;
  v_last     timestamptz;
  r          record;
  v_present  int;
  v_total    int;
  v_absent   text[];
  v_stuck    text[];
  v_names    text[];
begin
  select * into s from public.app_settings where id = 1;
  if s.vapid_public_key is null then return; end if;

  v_workday := extract(isodow from v_today)::int = any (s.att_days);
  v_start := coalesce(s.att_start, time '09:00');
  v_end := coalesce(s.att_end, time '17:00');

  -- Two reminders (opening time, +10 min) to students who have no record today. Approved leave
  -- already has a 'leave' row, so it is skipped automatically.
  if s.att_lat is not null and v_workday and v_now::time >= v_start and v_now::time < v_start + interval '10 minutes'
     and public._claim_slot('attendance', v_today::text) then
    perform public._notify(p.id, 'attendance', '📍 Mark your attendance',
        'Attendance is open' || coalesce(' until ' || public._fmt_time(s.att_end), '') ||
        coalesce('. Mark by ' || public._fmt_time(s.att_late_after) || ' to be on time', '') || '.', '/app', 'attendance')
      from public.profiles p
     where p.role = 'student' and p.is_active
       and not exists (select 1 from public.attendance a where a.student_id = p.id and a.day = v_today);
  end if;
  if s.att_lat is not null and v_workday and v_now::time >= v_start + interval '10 minutes'
     and v_now::time < coalesce(s.att_late_after, v_start + interval '30 minutes')
     and public._claim_slot('attendance2', v_today::text) then
    perform public._notify(p.id, 'attendance', '⏰ You have not marked attendance yet',
        coalesce('After ' || public._fmt_time(s.att_late_after) || ' it counts as late. ', '') || 'Open the app at the center and tap Mark attendance.',
        '/app', 'attendance')
      from public.profiles p
     where p.role = 'student' and p.is_active
       and not exists (select 1 from public.attendance a where a.student_id = p.id and a.day = v_today);
  end if;

  -- When the window closes, everyone without a record is stored as absent (explicit data for reports).
  if s.att_lat is not null and s.att_end is not null and v_workday and public._due(s.att_end)
     and public._claim_slot('close', v_today::text) then
    insert into public.attendance (student_id, day, status, source, marked_at, note)
    select p.id, v_today, 'absent', 'manual', now(), 'Not marked'
      from public.profiles p
     where p.role = 'student' and p.is_active
       and (p.created_at at time zone 'Asia/Karachi')::date <= v_today
       and (s.att_since is null or s.att_since <= v_today)
    on conflict (student_id, day) do nothing;
  end if;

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

  -- Daily summary after the window closes, per trainer: only students in their batches.
  if v_workday and public._due(v_end + interval '15 minutes') and public._claim_slot('summary', v_today::text) then
    for r in select x as id from public._staff_with('attendance') x loop
      select count(*) filter (where a.status in ('present', 'late'))::int, count(*)::int,
             array_agg(p.full_name order by p.full_name) filter (where a.status is null or a.status = 'absent')
        into v_present, v_total, v_absent
        from public.profiles p left join public.attendance a on a.student_id = p.id and a.day = v_today
       where p.role = 'student' and p.is_active and public._scope_ok(r.id, p.id);
      select array_agg(p.full_name order by p.full_name) into v_stuck
        from public.profiles p
       where p.role = 'student' and p.is_active and p.created_at < now() - interval '3 days'
         and public._scope_ok(r.id, p.id)
         and coalesce(greatest(
               (select max(t.updated_at) from public.task_progress t where t.student_id = p.id),
               (select max(o.updated_at) from public.outreach_logs o where o.student_id = p.id)
             ), '-infinity'::timestamptz) < now() - interval '3 days';
      if v_total > 0 then
        perform public._notify(r.id, 'summary', '📋 Today: ' || v_present || '/' || v_total || ' present',
            case when s.att_lat is not null then 'Absent: ' || public._names(v_absent) || '. ' else '' end ||
            'Stuck 3+ days: ' || public._names(v_stuck) || '.', '/admin/attendance', 'summary');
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

-- ---------------------------------------------------------------- grants
revoke all on function public._scope_ok(uuid, uuid) from public, anon, authenticated;
revoke all on function public._my_batches() from public, anon;
revoke all on function public._my_full_scope() from public, anon;
revoke all on function public._my_student_ids() from public, anon;
revoke all on function public._assert_batch_in_scope(text) from public, anon, authenticated;
revoke all on function public.admin_overview() from public, anon;
revoke all on function public.admin_create_user(text, text, text, text, text, text, text[], text[]) from public, anon;
revoke all on function public.super_set_batches(uuid, text[]) from public, anon;
revoke all on function public.run_schedules() from public, anon, authenticated;
grant execute on function public._my_batches() to authenticated;
grant execute on function public._my_full_scope() to authenticated;
grant execute on function public._my_student_ids() to authenticated;
grant execute on function public.admin_overview() to authenticated;
grant execute on function public.admin_create_user(text, text, text, text, text, text, text[], text[]) to authenticated;
grant execute on function public.super_set_batches(uuid, text[]) to authenticated;

-- Trainers and the batches they look after.
select full_name, email, role, batches from public.profiles where role <> 'student' order by role, full_name;
