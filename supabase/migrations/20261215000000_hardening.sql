-- =====================================================================
-- Incubation LMS — Performance + security pass.
--  * indexes for foreign keys and the "late" lookups
--  * no stray privileges: trigger/helper functions not callable through the API, no TRUNCATE etc.
--  * per-person rate limits on sensitive actions
--  * stronger checks for passwords set by trainers
--  * two-step login (TOTP): a trainer who turned it on has no trainer rights until the code is entered
-- Paste this whole file into Supabase → SQL Editor → Run. Safe to re-run. Needs the six earlier migrations.
-- =====================================================================

-- ---------------------------------------------------------------- indexes
-- Foreign keys: deleting a person updates these columns; without an index that is a full scan.
create index if not exists task_progress_reviewed_by_idx on public.task_progress (reviewed_by) where reviewed_by is not null;
create index if not exists attendance_marked_by_idx on public.attendance (marked_by) where marked_by is not null;
create index if not exists announcements_created_by_idx on public.announcements (created_by);
create index if not exists notification_queue_user_idx on public.notification_queue (user_id);
create index if not exists audit_log_actor_idx on public.audit_log (actor_id) where actor_id is not null;
create index if not exists leave_requests_decided_by_idx on public.leave_requests (decided_by) where decided_by is not null;
-- "Late comer" badge: late rows of a month.
create index if not exists attendance_late_idx on public.attendance (day, student_id) where status = 'late';

-- ---------------------------------------------------------------- privileges
-- Trigger functions and pure helpers are never called through the API.
do $$
declare f text;
begin
  foreach f in array array[
    'announcement_audit()', 'announcement_notify()', 'app_settings_audit()', 'app_settings_touch()',
    'notification_queue_kick()', 'outreach_touch()', 'task_progress_guard()',
    '_due(time)', '_fmt_time(time)', '_names(text[], integer)'
  ] loop
    if to_regprocedure('public.' || f) is not null then
      execute format('revoke all on function public.%s from public, anon, authenticated', f);
    end if;
  end loop;
end $$;

-- Nobody signed in needs TRUNCATE / TRIGGER / REFERENCES on app tables (row access stays governed by RLS).
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('revoke truncate, trigger, references on public.%I from anon, authenticated', t);
  end loop;
end $$;
-- Same for tables and functions created later: nothing for anon by default.
alter default privileges in schema public revoke truncate, trigger, references on tables from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, public;

-- ---------------------------------------------------------------- rate limits
create table if not exists public.rate_limits (
  user_id       uuid not null,
  action        text not null,
  window_start  timestamptz not null,
  hits          int not null default 0,
  primary key (user_id, action, window_start)
);
alter table public.rate_limits enable row level security;
revoke all on public.rate_limits from anon, authenticated;

-- At most p_max calls of p_action per person per fixed window. Counts calls that go through.
create or replace function public._rate_limit(p_action text, p_max int, p_window interval)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_secs  double precision := extract(epoch from p_window);
  v_start timestamptz := to_timestamp(floor(extract(epoch from now()) / v_secs) * v_secs);
  v_hits  int;
begin
  if v_uid is null then return; end if; -- cron / SQL editor
  insert into public.rate_limits as r (user_id, action, window_start, hits) values (v_uid, p_action, v_start, 1)
  on conflict (user_id, action, window_start) do update set hits = r.hits + 1
  returning hits into v_hits;
  if v_hits > p_max then
    raise exception 'Too many requests. Please wait a few minutes and try again.' using errcode = 'P0429';
  end if;
  if random() < 0.02 then delete from public.rate_limits where window_start < now() - interval '1 day'; end if;
end;
$$;

-- ---------------------------------------------------------------- passwords set by trainers
-- (Passwords people choose themselves go through Supabase Auth and its own policy.)
create or replace function public._assert_password_ok(p_password text)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if char_length(coalesce(p_password, '')) < 8 then raise exception 'Password must be at least 8 characters.'; end if;
  if char_length(p_password) > 72 then raise exception 'Password is too long (72 characters max).'; end if;
  if p_password !~ '[A-Za-z]' or p_password !~ '[0-9]' then raise exception 'Password needs at least one letter and one number.'; end if;
  if lower(p_password) in ('password1', 'password123', 'passw0rd', '12345678a', 'qwerty123', 'abc12345', 'pakistan1',
                           'pakistan123', 'welcome1', 'welcome123', 'student1', 'student123', 'admin123', 'letmein1')
     or p_password ~ '^(.)\1+$' then
    raise exception 'That password is too easy to guess. Please pick another.';
  end if;
end;
$$;

-- ---------------------------------------------------------------- two-step login (MFA)
-- True unless the person has a verified authenticator and this session has not passed it (aal2).
create or replace function public._aal_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select auth.jwt()) ->> 'aal', 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = (select auth.uid()) and f.status = 'verified')
$$;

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
  ) and public._aal_ok();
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
  ) and public._aal_ok();
$$;

create or replace function public.has_perm(p_perm text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select public._user_has_perm((select auth.uid()), p_perm) and public._aal_ok() $$;

create or replace function public._my_batches()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select case when role = 'super_admin' then array['boys', 'girls'] else batches end
                     from public.profiles
                    where id = (select auth.uid()) and is_active and role in ('admin', 'super_admin')
                      and public._aal_ok()), '{}')
$$;

create or replace function public._my_student_ids()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(s.id), '{}')
    from public.profiles me join public.profiles s on s.role = 'student'
   where me.id = (select auth.uid()) and me.is_active and public._aal_ok()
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
as $$ select public._scope_ok((select auth.uid()), p_student) and public._aal_ok() $$;

-- ---------------------------------------------------------------- functions with limits / checks
-- _create_auth_user: stronger password check
CREATE OR REPLACE FUNCTION public._create_auth_user(p_email text, p_password text, p_full_name text, p_role text, p_track text, p_batch text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_id    uuid := gen_random_uuid();
  v_email text := lower(btrim(p_email));
begin
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Please enter a valid email address.'; end if;
  perform public._assert_password_ok(p_password);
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
$function$;

-- late_comers: scope computed once per call instead of per row
CREATE OR REPLACE FUNCTION public.late_comers(p_month date DEFAULT NULL::date)
 RETURNS TABLE(student_id uuid, full_name text, batch text, lates integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me      public.profiles;
  v_from  date := date_trunc('month', coalesce(p_month, public.pk_today()))::date;
  v_ids   uuid[] := public._my_student_ids();
begin
  select * into me from public.profiles where id = (select auth.uid());
  if me.id is null or not me.is_active then return; end if;
  return query
    select p.id, p.full_name, p.batch, count(*)::int
      from public.attendance a join public.profiles p on p.id = a.student_id
     where a.status = 'late' and a.day >= v_from and a.day < (v_from + interval '1 month')::date
       and p.role = 'student' and p.is_active
       and case when me.role = 'student' then p.batch is not distinct from me.batch
                else p.id = any (v_ids) end
     group by p.id, p.full_name, p.batch
    having count(*) >= 4
     order by count(*) desc, p.full_name;
end;
$function$;

-- admin_set_password: at most 30 per 1 hour per person
CREATE OR REPLACE FUNCTION public.admin_set_password(p_user_id uuid, p_password text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_role text;
begin
  perform public._rate_limit('admin_set_password', 30, interval '1 hour');
  select role into v_role from public.profiles where id = p_user_id;
  if v_role is null then raise exception 'User not found.'; end if;
  if v_role = 'student' then
    if not public.has_perm('passwords.reset') then raise exception 'You do not have permission to reset passwords.'; end if;
    if not public._staff_can_see(p_user_id) then raise exception 'User not found.'; end if;
  elsif not public.is_super_admin() then
    raise exception 'Only the super admin can reset a trainer''s password.';
  end if;
  perform public._assert_password_ok(p_password);
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now()
   where id = p_user_id;
  perform public._audit('user.password_reset', p_user_id);
end;
$function$;

-- admin_create_user: at most 100 per 1 hour per person
CREATE OR REPLACE FUNCTION public.admin_create_user(p_email text, p_password text, p_full_name text, p_role text DEFAULT 'student'::text, p_track text DEFAULT NULL::text, p_batch text DEFAULT NULL::text, p_permissions text[] DEFAULT '{}'::text[], p_batches text[] DEFAULT NULL::text[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid;
begin
  perform public._rate_limit('admin_create_user', 100, interval '1 hour');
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
$function$;

-- admin_delete_user: at most 50 per 1 hour per person
CREATE OR REPLACE FUNCTION public.admin_delete_user(p_user_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare old public.profiles;
begin
  perform public._rate_limit('admin_delete_user', 50, interval '1 hour');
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
$function$;

-- admin_update_user: at most 200 per 1 hour per person
CREATE OR REPLACE FUNCTION public.admin_update_user(p_user_id uuid, p_full_name text, p_role text, p_track text, p_batch text, p_is_active boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare old public.profiles;
begin
  perform public._rate_limit('admin_update_user', 200, interval '1 hour');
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
$function$;

-- mark_attendance: at most 12 per 10 minutes per person
CREATE OR REPLACE FUNCTION public.mark_attendance(p_lat double precision, p_lng double precision, p_accuracy double precision)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me     public.profiles;
  s      public.app_settings;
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
  if not (extract(isodow from v_day)::int = any (s.att_days)) then
    raise exception 'There is no class today (%), so attendance is closed.', to_char(v_day, 'FMDay');
  end if;
  if s.att_start is not null and v_now::time < s.att_start then
    raise exception 'Attendance opens at %.', public._fmt_time(s.att_start);
  end if;
  if s.att_end is not null and v_now::time > s.att_end then
    raise exception 'Attendance closed at % today.', public._fmt_time(s.att_end);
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
          case when s.att_late_after is not null and v_now::time > s.att_late_after then 'late' else 'present' end,
          'gps', now(), round(v_dist), round(p_accuracy))
  returning * into v_row;

  return jsonb_build_object('day', v_row.day, 'status', v_row.status, 'marked_at', v_row.marked_at,
                            'distance_m', v_row.distance_m, 'accuracy_m', v_row.accuracy_m);
end;
$function$;

-- request_leave: at most 10 per 1 hour per person
CREATE OR REPLACE FUNCTION public.request_leave(p_from date, p_to date, p_reason text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me     public.profiles;
  v_id   bigint;
  v_today date := public.pk_today();
begin
  perform public._rate_limit('request_leave', 10, interval '1 hour');
  select * into me from public.profiles where id = (select auth.uid());
  if me.id is null or not me.is_active or me.role <> 'student' then raise exception 'Only students can request leave.'; end if;
  if p_from is null or p_to is null or p_to < p_from then raise exception 'Pick a valid date range.'; end if;
  if p_from < v_today - 7 then raise exception 'Leave can be requested for at most 7 days back.'; end if;
  if p_to > v_today + 60 then raise exception 'Leave can be requested at most 60 days ahead.'; end if;
  if p_to - p_from > 30 then raise exception 'One request can cover at most 31 days.'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'Please write a short reason.'; end if;
  if (select count(*) from public.leave_requests where student_id = me.id and status = 'pending') >= 5 then
    raise exception 'You already have 5 requests waiting. Wait for a decision first.';
  end if;
  if exists (select 1 from public.leave_requests
              where student_id = me.id and status in ('pending', 'approved')
                and day_from <= p_to and day_to >= p_from) then
    raise exception 'You already have a request for some of these days.';
  end if;

  insert into public.leave_requests (student_id, day_from, day_to, reason)
  values (me.id, p_from, p_to, left(btrim(p_reason), 500))
  returning id into v_id;

  perform public._notify(x, 'leave', '🗓️ Leave request from ' || me.full_name,
      public._leave_days_text(p_from, p_to) || ': ' || left(btrim(p_reason), 120), '/admin/attendance', 'leave:' || v_id)
    from public._staff_for('attendance', me.id) x;
  return v_id;
end;
$function$;

-- cancel_leave: at most 20 per 1 hour per person
CREATE OR REPLACE FUNCTION public.cancel_leave(p_id bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform public._rate_limit('cancel_leave', 20, interval '1 hour');
  update public.leave_requests set status = 'cancelled'
   where id = p_id and student_id = (select auth.uid()) and status = 'pending';
  if not found then raise exception 'Only your own waiting requests can be cancelled.'; end if;
end;
$function$;

-- send_test_push: at most 5 per 10 minutes per person
CREATE OR REPLACE FUNCTION public.send_test_push()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare n int;
begin
  perform public._rate_limit('send_test_push', 5, interval '10 minutes');
  if not public.is_active_member() then raise exception 'Not signed in.'; end if;
  if not exists (select 1 from public.app_settings where id = 1 and vapid_public_key is not null) then
    raise exception 'Notifications are not set up yet (no VAPID key).';
  end if;
  select count(*) into n from public.push_subscriptions where user_id = (select auth.uid());
  if n = 0 then raise exception 'Notifications are not turned on for any of your devices.'; end if;
  perform public._notify((select auth.uid()), 'test', '🔔 Test notification', 'Notifications work on this device.', '/', 'test');
  return n;
end;
$function$;

-- set_avatar: at most 20 per 1 hour per person
CREATE OR REPLACE FUNCTION public.set_avatar(p_user uuid, p_present boolean)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v int;
begin
  perform public._rate_limit('set_avatar', 20, interval '1 hour');
  if not public._can_edit_avatar(p_user::text) then raise exception 'You cannot change this photo.'; end if;
  if p_present and not exists (select 1 from storage.objects where bucket_id = 'avatars' and name = p_user::text) then
    raise exception 'Upload the photo first.';
  end if;
  update public.profiles
     set avatar_version = case when p_present then coalesce(avatar_version, 0) + 1 end
   where id = p_user
  returning avatar_version into v;
  if p_user <> (select auth.uid()) then
    perform public._audit(case when p_present then 'user.photo' else 'user.photo_remove' end, p_user);
  end if;
  return v;
end;
$function$;

-- super_set_permissions: at most 100 per 1 hour per person
CREATE OR REPLACE FUNCTION public.super_set_permissions(p_user_id uuid, p_permissions text[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare old public.profiles;
begin
  perform public._rate_limit('super_set_permissions', 100, interval '1 hour');
  if not public.is_super_admin() then raise exception 'Only the super admin can change permissions.'; end if;
  select * into old from public.profiles where id = p_user_id;
  if old.id is null then raise exception 'User not found.'; end if;
  if old.role <> 'admin' then raise exception 'Permissions apply to trainers (admins) only.'; end if;
  update public.profiles set permissions = coalesce(p_permissions, '{}') where id = p_user_id;
  perform public._audit('user.permissions', p_user_id,
    jsonb_build_object('from', to_jsonb(old.permissions), 'to', to_jsonb(coalesce(p_permissions, '{}'))));
end;
$function$;

-- super_set_batches: at most 100 per 1 hour per person
CREATE OR REPLACE FUNCTION public.super_set_batches(p_user_id uuid, p_batches text[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare old public.profiles;
begin
  perform public._rate_limit('super_set_batches', 100, interval '1 hour');
  if not public.is_super_admin() then raise exception 'Only the super admin can change a trainer''s batches.'; end if;
  select * into old from public.profiles where id = p_user_id;
  if old.id is null then raise exception 'User not found.'; end if;
  if old.role <> 'admin' then raise exception 'Batches apply to trainers (admins) only.'; end if;
  if coalesce(cardinality(p_batches), 0) = 0 then raise exception 'Pick at least one batch.'; end if;
  update public.profiles set batches = (select array_agg(distinct b order by b) from unnest(p_batches) b) where id = p_user_id;
  perform public._audit('user.batches', p_user_id, jsonb_build_object('from', to_jsonb(old.batches), 'to', to_jsonb(p_batches)));
end;
$function$;

-- decide_leave: at most 200 per 1 hour per person
CREATE OR REPLACE FUNCTION public.decide_leave(p_id bigint, p_approve boolean, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r      public.leave_requests;
  s      public.app_settings;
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
    select * into s from public.app_settings where id = 1;
    -- Class days in the range become 'leave'. Days the student actually attended stay as they are.
    insert into public.attendance (student_id, day, status, source, marked_at, note, marked_by)
    select r.student_id, d::date, 'leave', 'manual', now(), left('Leave: ' || r.reason, 300), (select auth.uid())
      from generate_series(r.day_from, r.day_to, interval '1 day') d
     where extract(isodow from d)::int = any (s.att_days)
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
$function$;

-- admin_review: at most 600 per 1 hour per person
CREATE OR REPLACE FUNCTION public.admin_review(p_student uuid, p_task_id text, p_status text, p_feedback text, p_ctx jsonb DEFAULT '{}'::jsonb)
 RETURNS task_progress
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  old_row public.task_progress;
  new_row public.task_progress;
  v_fb    text := nullif(btrim(p_feedback), '');
  v_task  text := coalesce(nullif(p_ctx->>'task_title', ''), 'your task');
  v_url   text := coalesce('/app/level/' || nullif(p_ctx->>'level_slug', ''), '/app');
  v_ids   text[];
  v_left  int;
begin
  perform public._rate_limit('admin_review', 600, interval '1 hour');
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
$function$;

-- admin_set_attendance: at most 600 per 1 hour per person
CREATE OR REPLACE FUNCTION public.admin_set_attendance(p_student uuid, p_day date, p_status text, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare old public.attendance;
begin
  perform public._rate_limit('admin_set_attendance', 600, interval '1 hour');
  if not public.has_perm('attendance') then raise exception 'You do not have permission to manage attendance.'; end if;
  if not public._staff_can_see(p_student) then raise exception 'Student not found.'; end if;
  if p_day > public.pk_today() and p_status is distinct from 'leave' then
    raise exception 'Only leave can be set for a future day.';
  end if;
  select * into old from public.attendance where student_id = p_student and day = p_day;
  if p_status is null then
    delete from public.attendance where student_id = p_student and day = p_day;
  else
    if p_status not in ('present', 'late', 'absent', 'leave') then raise exception 'Unknown status.'; end if;
    insert into public.attendance (student_id, day, status, source, marked_at, note, marked_by)
    values (p_student, p_day, p_status, 'manual', now(), nullif(btrim(p_note), ''), (select auth.uid()))
    on conflict (student_id, day) do update
      set status = excluded.status, source = 'manual', note = excluded.note, marked_by = excluded.marked_by;
  end if;
  perform public._audit('attendance.set', p_student,
    jsonb_build_object('day', p_day, 'from', old.status, 'to', p_status, 'note', nullif(btrim(p_note), '')));
end;
$function$;

-- save_push_subscription: at most 20 per 1 hour per person
CREATE OR REPLACE FUNCTION public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid := (select auth.uid());
begin
  perform public._rate_limit('save_push_subscription', 20, interval '1 hour');
  if uid is null or not public.is_active_member() then raise exception 'Not signed in.'; end if;
  if p_endpoint !~ '^https://' then raise exception 'Invalid push address.'; end if;
  -- A shared computer moves to whoever signed in last.
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth, user_agent)
  values (p_endpoint, uid, p_p256dh, p_auth, left(p_user_agent, 300))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
        user_agent = excluded.user_agent, created_at = now();
  -- Keep at most 8 devices per person.
  delete from public.push_subscriptions
   where user_id = uid
     and endpoint in (select endpoint from public.push_subscriptions where user_id = uid order by created_at desc offset 8);
end;
$function$;

-- ---------------------------------------------------------------- grants
revoke all on function public._rate_limit(text, int, interval) from public, anon, authenticated;
revoke all on function public._assert_password_ok(text) from public, anon, authenticated;
revoke all on function public._aal_ok() from public, anon;
grant execute on function public._aal_ok() to authenticated;

-- What is still callable by signed-in users (should be the app's RPCs and the RLS helpers only).
select p.proname as callable_by_signed_in
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef
   and has_function_privilege('authenticated', p.oid, 'execute') order by 1;
