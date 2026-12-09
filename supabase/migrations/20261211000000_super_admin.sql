-- =====================================================================
-- Incubation LMS — Super admin, per-admin permissions, audit log.
-- Paste this whole file into Supabase → SQL Editor → Run. Safe to re-run.
-- Needs the two earlier migrations. Makes assasinhack0@gmail.com the super admin.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Roles and permissions
-- ---------------------------------------------------------------------

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('super_admin', 'admin', 'student'));

-- What a regular admin (trainer) may do. Super admins can do everything; students have none.
-- First run only: existing trainers keep everything they could do before (except managing other admins).
-- (Done once, so re-running this file never undoes permissions the super admin removed later.)
do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'profiles' and column_name = 'permissions') then
    alter table public.profiles add column permissions text[] not null default '{}';
    update public.profiles
       set permissions = '{students.create,students.edit,students.delete,passwords.reset,review,attendance,announcements,settings}'
     where role = 'admin';
  end if;
end $$;
alter table public.profiles drop constraint if exists profiles_permissions_check;
alter table public.profiles add constraint profiles_permissions_check check (permissions <@ array[
  'students.create', 'students.edit', 'students.delete', 'passwords.reset',
  'review', 'attendance', 'announcements', 'settings'
]::text[]);

update public.profiles set role = 'super_admin', is_active = true, permissions = '{}'
 where lower(email) = 'assasinhack0@gmail.com';

-- "Staff" = admin or super admin. Used for reading (dashboards); writes check has_perm().
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role in ('admin', 'super_admin') and is_active
  );
$$;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'super_admin' and is_active
  );
$$;

create or replace function public._user_has_perm(p_user uuid, p_perm text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = p_user and is_active
      and (role = 'super_admin' or (role = 'admin' and p_perm = any (permissions)))
  );
$$;

create or replace function public.has_perm(p_perm text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select public._user_has_perm((select auth.uid()), p_perm) $$;

-- ---------------------------------------------------------------------
-- Audit log (super admin only)
-- ---------------------------------------------------------------------

create table if not exists public.audit_log (
  id           bigint generated always as identity primary key,
  at           timestamptz not null default now(),
  actor_id     uuid references public.profiles (id) on delete set null,
  actor_name   text,
  action       text not null,
  target_id    uuid,
  target_name  text,
  details      jsonb not null default '{}'::jsonb
);

create index if not exists audit_log_at_idx on public.audit_log (at desc);

alter table public.audit_log enable row level security;

drop policy if exists "audit: super admin reads" on public.audit_log;
create policy "audit: super admin reads" on public.audit_log
  for select to authenticated using ((select public.is_super_admin()));

revoke all on public.audit_log from anon;
revoke insert, update, delete on public.audit_log from authenticated;

create or replace function public._audit(p_action text, p_target uuid, p_details jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_log (actor_id, actor_name, action, target_id, target_name, details)
  values (
    (select auth.uid()),
    (select full_name from public.profiles where id = (select auth.uid())),
    p_action,
    p_target,
    (select full_name from public.profiles where id = p_target),
    coalesce(p_details, '{}'::jsonb)
  );
end;
$$;

-- Keep 1 year.
create or replace function public._audit_trim()
returns void
language sql
security definer
set search_path = ''
as $$ delete from public.audit_log where at < now() - interval '365 days' $$;

-- At least one active super admin must remain after a change.
create or replace function public._assert_super_left(p_excluding uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.profiles where role = 'super_admin' and is_active and id <> p_excluding) then
    raise exception 'There must always be at least one active super admin.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- User management (each function checks permissions itself)
-- ---------------------------------------------------------------------

-- _create_auth_user from the first migration: allow the super_admin role.
create or replace function public._create_auth_user(
  p_email text, p_password text, p_full_name text, p_role text, p_track text, p_batch text
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id    uuid := gen_random_uuid();
  v_email text := lower(btrim(p_email));
begin
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Please enter a valid email address.'; end if;
  if char_length(coalesce(p_password, '')) < 8 then raise exception 'Password must be at least 8 characters.'; end if;
  if coalesce(btrim(p_full_name), '') = '' then raise exception 'Full name is required.'; end if;
  if p_role not in ('super_admin', 'admin', 'student') then raise exception 'Unknown role.'; end if;
  if p_role = 'student' and p_track is null then raise exception 'Please assign a field (track) to the student.'; end if;
  if exists (select 1 from auth.users where email = v_email) then raise exception 'A user with this email already exists.'; end if;

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token
  ) values (
    '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
    extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
    jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email')),
    jsonb_build_object('full_name', btrim(p_full_name)),
    now(), now(), '', '', '', '', '', '', '', ''
  );
  insert into auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id::text, v_id,
          jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true), 'email', now(), now(), now());
  insert into public.profiles (id, email, full_name, role, track_id, batch)
  values (v_id, v_email, btrim(p_full_name), p_role, case when p_role = 'student' then p_track end, case when p_role = 'student' then p_batch end);
  return v_id;
end;
$$;
revoke all on function public._create_auth_user(text, text, text, text, text, text) from public, anon, authenticated;

drop function if exists public.admin_create_user(text, text, text, text, text, text);
create or replace function public.admin_create_user(
  p_email text, p_password text, p_full_name text,
  p_role text default 'student', p_track text default null, p_batch text default null,
  p_permissions text[] default '{}'
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  if p_role = 'student' then
    if not public.has_perm('students.create') then raise exception 'You do not have permission to add students.'; end if;
  elsif not public.is_super_admin() then
    raise exception 'Only the super admin can add trainers or admins.';
  end if;
  v_id := public._create_auth_user(p_email, p_password, p_full_name, p_role, p_track, p_batch);
  if p_role = 'admin' then
    update public.profiles set permissions = coalesce(p_permissions, '{}') where id = v_id;
  end if;
  perform public._audit('user.create', v_id, jsonb_build_object('role', p_role, 'email', lower(btrim(p_email)),
    'track', p_track, 'batch', p_batch, 'permissions', case when p_role = 'admin' then to_jsonb(p_permissions) end));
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
    -- Anything touching a trainer/admin, or any role change: super admin only.
    if not public.is_super_admin() then raise exception 'Only the super admin can change trainers, admins or roles.'; end if;
    if p_user_id = (select auth.uid()) and (p_role <> 'super_admin' or not p_is_active) then
      raise exception 'You cannot demote or pause yourself.';
    end if;
    if old.role = 'super_admin' and (p_role <> 'super_admin' or not p_is_active) then
      perform public._assert_super_left(p_user_id);
    end if;
  elsif not public.has_perm('students.edit') then
    raise exception 'You do not have permission to edit students.';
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

create or replace function public.super_set_permissions(p_user_id uuid, p_permissions text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare old public.profiles;
begin
  if not public.is_super_admin() then raise exception 'Only the super admin can change permissions.'; end if;
  select * into old from public.profiles where id = p_user_id;
  if old.id is null then raise exception 'User not found.'; end if;
  if old.role <> 'admin' then raise exception 'Permissions apply to trainers (admins) only.'; end if;
  update public.profiles set permissions = coalesce(p_permissions, '{}') where id = p_user_id;
  perform public._audit('user.permissions', p_user_id,
    jsonb_build_object('from', to_jsonb(old.permissions), 'to', to_jsonb(coalesce(p_permissions, '{}'))));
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
  else
    if not public.is_super_admin() then raise exception 'Only the super admin can delete trainers or admins.'; end if;
    if old.role = 'super_admin' then perform public._assert_super_left(p_user_id); end if;
  end if;
  perform public._audit('user.delete', p_user_id, jsonb_build_object('name', old.full_name, 'email', old.email, 'role', old.role));
  delete from auth.users where id = p_user_id;
end;
$$;

-- Dashboard: same as before, plus each person's permissions.
drop function if exists public.admin_overview();
create or replace function public.admin_overview()
returns table (
  id uuid, email text, full_name text, role text, track_id text, batch text,
  is_active boolean, created_at timestamptz, last_seen_at timestamptz,
  done_ids text[], pending_count int, changes_count int,
  last_activity timestamptz, touches_7d int, replies_7d int, outreach_days_7d int,
  permissions text[]
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Only trainers can view the overview.'; end if;
  return query
  select p.id, p.email, p.full_name, p.role, p.track_id, p.batch, p.is_active, p.created_at, p.last_seen_at,
         coalesce(tp.done_ids, '{}'::text[]), coalesce(tp.pending_count, 0), coalesce(tp.changes_count, 0),
         greatest(tp.last_activity, ol.last_activity),
         coalesce(ol.touches, 0), coalesce(ol.replies, 0), coalesce(ol.days, 0),
         p.permissions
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
   order by p.role, p.full_name;
end;
$$;

-- ---------------------------------------------------------------------
-- Reviews, attendance, announcements, settings: permission checks
-- ---------------------------------------------------------------------

-- Trainers without "review" cannot approve or send back, even with a direct table update.
create or replace function public.task_progress_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  admin boolean := public.is_admin();
begin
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
    if new.status in ('approved', 'changes_requested')
       and (tg_op = 'INSERT' or new.status is distinct from old.status or new.feedback is distinct from old.feedback) then
      new.reviewed_by := (select auth.uid());
      new.reviewed_at := now();
    end if;
  end if;
  return new;
end;
$$;

drop policy if exists "progress: delete own unapproved or admin" on public.task_progress;
create policy "progress: delete own unapproved or admin" on public.task_progress
  for delete to authenticated
  using ((student_id = (select auth.uid()) and status in ('done', 'submitted')) or (select public.has_perm('review')));

-- admin_review: same as before, gated on "review".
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

create or replace function public.admin_set_attendance(p_student uuid, p_day date, p_status text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare old public.attendance;
begin
  if not public.has_perm('attendance') then raise exception 'You do not have permission to manage attendance.'; end if;
  if p_day > public.pk_today() then raise exception 'You cannot mark attendance for a future day.'; end if;
  if not exists (select 1 from public.profiles where id = p_student and role = 'student') then raise exception 'Student not found.'; end if;
  select * into old from public.attendance where student_id = p_student and day = p_day;
  if p_status is null then
    delete from public.attendance where student_id = p_student and day = p_day;
  else
    if p_status not in ('present', 'absent', 'leave') then raise exception 'Unknown status.'; end if;
    insert into public.attendance (student_id, day, status, source, marked_at, note, marked_by)
    values (p_student, p_day, p_status, 'manual', now(), nullif(btrim(p_note), ''), (select auth.uid()))
    on conflict (student_id, day) do update
      set status = excluded.status, source = 'manual', note = excluded.note, marked_by = excluded.marked_by;
  end if;
  perform public._audit('attendance.set', p_student,
    jsonb_build_object('day', p_day, 'from', old.status, 'to', p_status, 'note', nullif(btrim(p_note), '')));
end;
$$;

drop policy if exists "announcements: admins write" on public.announcements;
create policy "announcements: admins write" on public.announcements
  for insert to authenticated
  with check ((select public.has_perm('announcements')) and created_by = (select auth.uid()));

drop policy if exists "announcements: admins delete" on public.announcements;
create policy "announcements: admins delete" on public.announcements
  for delete to authenticated using ((select public.has_perm('announcements')));

create or replace function public.announcement_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public._audit('announcement.send', null, jsonb_build_object('title', new.title, 'audience', new.audience, 'value', new.audience_value));
    return new;
  end if;
  perform public._audit('announcement.delete', null, jsonb_build_object('title', old.title));
  return old;
end;
$$;
drop trigger if exists announcement_audit on public.announcements;
create trigger announcement_audit after insert or delete on public.announcements
  for each row execute function public.announcement_audit();

drop policy if exists "settings: admins update" on public.app_settings;
create policy "settings: admins update" on public.app_settings
  for update to authenticated using ((select public.has_perm('settings'))) with check ((select public.has_perm('settings')));

create or replace function public.app_settings_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then return new; end if; -- SQL editor / system changes
  perform public._audit('settings.update', null, jsonb_strip_nulls(jsonb_build_object(
    'place', case when old.att_place is distinct from new.att_place then new.att_place end,
    'location', case when old.att_lat is distinct from new.att_lat or old.att_lng is distinct from new.att_lng then 'changed' end,
    'radius_m', case when old.att_radius_m is distinct from new.att_radius_m then new.att_radius_m end,
    'hours', case when old.att_start is distinct from new.att_start or old.att_end is distinct from new.att_end
                  then concat_ws('–', new.att_start, new.att_end) end,
    'days', case when old.att_days is distinct from new.att_days then to_jsonb(new.att_days) end,
    'push_keys', case when old.vapid_public_key is distinct from new.vapid_public_key then 'regenerated' end)));
  return new;
end;
$$;
drop trigger if exists app_settings_audit on public.app_settings;
create trigger app_settings_audit after update on public.app_settings
  for each row execute function public.app_settings_audit();

-- Notifications for trainers: submissions → those who can review; daily summary → those who manage attendance.
create or replace function public._staff_with(p_perm text)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.profiles
   where is_active and (role = 'super_admin' or (role = 'admin' and p_perm = any (permissions)))
$$;

-- run_schedules from the attendance migration, with staff targeting by permission.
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

  if s.att_lat is not null and v_workday and public._due(v_start) and public._claim_slot('attendance', v_today::text) then
    perform public._notify(p.id, 'attendance', '📍 Mark your attendance',
        'Attendance is open' || coalesce(' until ' || public._fmt_time(s.att_end), '') ||
        coalesce('. Be at ' || nullif(s.att_place, ''), '') || '.', '/app', 'attendance')
      from public.profiles p
     where p.role = 'student' and p.is_active
       and not exists (select 1 from public.attendance a where a.student_id = p.id and a.day = v_today);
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

  if v_now::time between time '08:00' and time '22:00'
     and public._claim_slot('submissions', to_char(v_now, 'YYYY-MM-DD HH24')) then
    select max(ran_at) into v_last from public.schedule_log
     where job = 'submissions' and slot <> to_char(v_now, 'YYYY-MM-DD HH24');
    select count(*)::int, array_agg(distinct p.full_name) into v_total, v_names
      from public.task_progress t join public.profiles p on p.id = t.student_id
     where t.status = 'submitted' and t.updated_at > coalesce(v_last, now() - interval '1 hour');
    if v_total > 0 then
      select count(*)::int into v_present from public.task_progress where status = 'submitted';
      perform public._notify(x, 'submissions',
          '📥 ' || v_total || ' new submission' || case when v_total > 1 then 's' else '' end || ' to review',
          'From ' || public._names(v_names, 3) || '. ' || v_present || ' waiting in total.', '/admin/review', 'submissions')
        from public._staff_with('review') x;
    end if;
  end if;

  if v_workday and public._due(v_end + interval '15 minutes') and public._claim_slot('summary', v_today::text) then
    select count(*) filter (where a.status = 'present')::int, count(*)::int,
           array_agg(p.full_name order by p.full_name) filter (where a.status is distinct from 'present' and a.status is distinct from 'leave')
      into v_present, v_total, v_absent
      from public.profiles p left join public.attendance a on a.student_id = p.id and a.day = v_today
     where p.role = 'student' and p.is_active;
    select array_agg(p.full_name order by p.full_name) into v_stuck
      from public.profiles p
     where p.role = 'student' and p.is_active and p.created_at < now() - interval '3 days'
       and coalesce(greatest(
             (select max(t.updated_at) from public.task_progress t where t.student_id = p.id),
             (select max(o.updated_at) from public.outreach_logs o where o.student_id = p.id)
           ), '-infinity'::timestamptz) < now() - interval '3 days';
    if v_total > 0 then
      perform public._notify(x, 'summary', '📋 Today: ' || v_present || '/' || v_total || ' present',
          case when s.att_lat is not null then 'Absent: ' || public._names(v_absent) || '. ' else '' end ||
          'Stuck 3+ days: ' || public._names(v_stuck) || '.', '/admin/attendance', 'summary')
        from public._staff_with('attendance') x;
    end if;
  end if;

  if exists (select 1 from public.notification_queue where sent_at is null and created_at < now() - interval '2 minutes') then
    perform public._kick_push();
  end if;
  delete from public.notification_queue where created_at < now() - interval '14 days';
  delete from public.schedule_log where ran_at < now() - interval '30 days';
  if extract(hour from v_now) = 3 and extract(minute from v_now) < 5 then perform public._audit_trim(); end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Permissions for functions
-- ---------------------------------------------------------------------

revoke all on function public.is_super_admin() from public, anon;
revoke all on function public.has_perm(text) from public, anon;
revoke all on function public._user_has_perm(uuid, text) from public, anon, authenticated;
revoke all on function public._audit(text, uuid, jsonb) from public, anon, authenticated;
revoke all on function public._audit_trim() from public, anon, authenticated;
revoke all on function public._assert_super_left(uuid) from public, anon, authenticated;
revoke all on function public._staff_with(text) from public, anon, authenticated;
revoke all on function public.admin_create_user(text, text, text, text, text, text, text[]) from public, anon;
revoke all on function public.super_set_permissions(uuid, text[]) from public, anon;
revoke all on function public.admin_overview() from public, anon;
revoke all on function public.run_schedules() from public, anon, authenticated;

grant execute on function public.is_super_admin() to authenticated;
grant execute on function public.has_perm(text) to authenticated;
grant execute on function public.admin_create_user(text, text, text, text, text, text, text[]) to authenticated;
grant execute on function public.super_set_permissions(uuid, text[]) to authenticated;
grant execute on function public.admin_overview() to authenticated;

-- Show who is super admin after running (should list Ameen).
-- ---------------------------------------------------------------- fix: late-evening jobs
-- A job due at e.g. 23:15 has its 2-hour window run past midnight; the old check never matched it.
create or replace function public._due(p_at time)
returns boolean
language sql
stable
set search_path = ''
as $$
  select case when n >= p_at then n - p_at else n - p_at + interval '24 hours' end < interval '2 hours'
  from (select public.pk_now()::time as n) t
$$;

select email, role from public.profiles where role = 'super_admin';
