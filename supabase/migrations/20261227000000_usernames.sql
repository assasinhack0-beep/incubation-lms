-- =====================================================================
-- Incubation LMS — Item 19: sign in with a username or an email
-- =====================================================================
-- * Every account has a unique username (3-30 chars: a-z 0-9 . _, not starting or ending with a dot,
--   no "..", unique ignoring case). Existing accounts get one from their email (ameen@x.com -> ameen).
-- * Email is optional. Supabase Auth still needs one, so an account without an email gets an internal
--   address u-<id>@users.lms.brandwings.online in auth.users only. It is never shown (profiles.email
--   stays empty) and never emailed (accounts are created here, no confirmation or reset mails exist).
--   It uses the account id, not the username, so renaming never collides with another account.
-- * Sign-in by username goes through the "login" Edge Function, which calls login_lookup /
--   login_result below with the service role. Nothing here lets anyone map a username to an email.
-- Safe to run more than once.
-- =====================================================================

alter table public.profiles alter column email drop not null;
alter table public.profiles add column if not exists username text;
alter table public.profiles drop constraint if exists profiles_username_check;
alter table public.profiles add constraint profiles_username_check
  check (username ~ '^[a-z0-9_][a-z0-9._]{1,28}[a-z0-9_]$' and position('..' in username) = 0);
create unique index if not exists profiles_username_key on public.profiles (lower(username));
grant select (username) on public.profiles to authenticated;

create or replace function public._placeholder_domain() returns text
language sql immutable set search_path = '' as $$ select 'users.lms.brandwings.online' $$;

create or replace function public._placeholder_email(p_id uuid) returns text
language sql immutable set search_path = ''
as $$ select 'u-' || replace(p_id::text, '-', '') || '@' || public._placeholder_domain() $$;

-- 'Ayesha Khan' -> 'ayesha.khan'; 'ameen_92@x.com' local part -> 'ameen_92'. Leaves room for a number.
create or replace function public._username_base(p text) returns text
language plpgsql immutable set search_path = ''
as $$
declare v text := lower(coalesce(p, ''));
begin
  v := regexp_replace(v, '[^a-z0-9_]+', '.', 'g');
  v := rtrim(left(btrim(v, '.'), 26), '.');
  if v = '' then return 'user'; end if;
  if char_length(v) < 3 then return v || '.user'; end if;
  return v;
end;
$$;

-- The base itself if free, else base2, base3, ... (p_except: the account being edited).
create or replace function public._username_free(p_base text, p_except uuid default null) returns text
language plpgsql stable security definer set search_path = ''
as $$
declare v text;
begin
  for i in 1..10000 loop
    v := case when i = 1 then p_base else p_base || i end;
    if not exists (select 1 from public.profiles where lower(username) = v and id is distinct from p_except) then return v; end if;
  end loop;
  raise exception 'Could not find a free username.';
end;
$$;

create or replace function public._assert_username_ok(p text) returns void
language plpgsql immutable set search_path = ''
as $$
begin
  if p is null or p !~ '^[a-z0-9_][a-z0-9._]{1,28}[a-z0-9_]$' or position('..' in p) > 0 then
    raise exception 'A username is 3 to 30 characters: lowercase letters, digits, dot and underscore, not starting or ending with a dot.';
  end if;
end;
$$;

-- Backfill existing accounts (oldest first, so the first "ameen" keeps the plain name).
do $$
declare r record;
begin
  for r in select id, email, full_name from public.profiles where username is null order by created_at, id loop
    update public.profiles
       set username = public._username_free(public._username_base(coalesce(nullif(split_part(r.email, '@', 1), ''), r.full_name)), r.id)
     where id = r.id;
  end loop;
end $$;
alter table public.profiles alter column username set not null;

-- Any other way a profile gets created (SQL Editor, older scripts) still gets a username.
create or replace function public.profiles_username_default() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.username is null then
    new.username := public._username_free(public._username_base(coalesce(nullif(split_part(new.email, '@', 1), ''), new.full_name)), new.id);
  else
    new.username := lower(btrim(new.username));
  end if;
  return new;
end;
$$;
revoke all on function public.profiles_username_default() from public, anon, authenticated;
drop trigger if exists profiles_username_default on public.profiles;
create trigger profiles_username_default before insert on public.profiles
  for each row execute function public.profiles_username_default();

revoke all on function public._username_free(text, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Creating accounts: email optional, username required (or generated from the name)
-- ---------------------------------------------------------------------
drop function if exists public.bootstrap_admin(text, text, text);
drop function if exists public.admin_create_user(text, text, text, text, text, text, text[], text[]);
drop function if exists public._create_auth_user(text, text, text, text, text, text);

create or replace function public._create_auth_user(
  p_email text, p_password text, p_full_name text, p_role text, p_track text, p_batch text, p_username text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id    uuid := gen_random_uuid();
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_user  text := nullif(lower(btrim(coalesce(p_username, ''))), '');
begin
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Please enter a valid email address.'; end if;
  if v_email like '%@' || public._placeholder_domain() then raise exception 'This email address is reserved. Leave the email empty instead.'; end if;
  perform public._assert_password_ok(p_password);
  if coalesce(btrim(p_full_name), '') = '' then raise exception 'Full name is required.'; end if;
  if p_role not in ('super_admin', 'admin', 'student') then raise exception 'Unknown role.'; end if;
  if p_role = 'student' and p_track is null then raise exception 'Please assign a field (track) to the student.'; end if;
  if v_email is not null and exists (select 1 from auth.users where lower(email) = v_email) then raise exception 'A user with this email already exists.'; end if;
  if v_user is null then
    v_user := public._username_free(public._username_base(p_full_name));
  else
    perform public._assert_username_ok(v_user);
    if exists (select 1 from public.profiles where lower(username) = v_user) then raise exception 'This username is taken. Try another one.'; end if;
  end if;

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token
  ) values (
    '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated',
    coalesce(v_email, public._placeholder_email(v_id)),
    extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
    jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email')),
    jsonb_build_object('full_name', btrim(p_full_name)),
    now(), now(), '', '', '', '', '', '', '', ''
  );
  insert into auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id::text, v_id,
          jsonb_build_object('sub', v_id::text, 'email', coalesce(v_email, public._placeholder_email(v_id)), 'email_verified', true),
          'email', now(), now(), now());
  insert into public.profiles (id, email, username, full_name, role, track_id, batch)
  values (v_id, v_email, v_user, btrim(p_full_name), p_role,
          case when p_role = 'student' then p_track end, case when p_role = 'student' then p_batch end);
  return v_id;
exception when unique_violation then
  raise exception 'This username or email is already used by another account.';
end;
$$;
revoke all on function public._create_auth_user(text, text, text, text, text, text, text) from public, anon, authenticated;

-- First admin, from the SQL Editor only:  select public.bootstrap_admin('you@example.com', 'a-strong-password', 'Your Name');
create or replace function public.bootstrap_admin(p_email text, p_password text, p_full_name text)
returns uuid language plpgsql security definer set search_path = ''
as $$ begin return public._create_auth_user(p_email, p_password, p_full_name, 'admin', null, null, null); end; $$;
revoke all on function public.bootstrap_admin(text, text, text) from public, anon, authenticated;

create or replace function public.admin_create_user(
  p_email text, p_password text, p_full_name text, p_role text default 'student', p_track text default null,
  p_batch text default null, p_permissions text[] default '{}', p_batches text[] default null, p_username text default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid; v_user text;
begin
  perform public._rate_limit('admin_create_user', 100, interval '1 hour');
  if p_role = 'student' then
    if not public.has_perm('students.create') then raise exception 'You do not have permission to add students.'; end if;
    perform public._assert_batch_in_scope(p_batch);
  elsif not public.is_super_admin() then
    raise exception 'Only the super admin can add trainers or admins.';
  end if;
  v_id := public._create_auth_user(p_email, p_password, p_full_name, p_role, p_track, p_batch, p_username);
  if p_role = 'admin' then
    update public.profiles set permissions = coalesce(p_permissions, '{}'),
                               batches = coalesce(nullif(p_batches, '{}'), array['boys', 'girls'])
     where id = v_id;
  end if;
  select username into v_user from public.profiles where id = v_id;
  perform public._audit('user.create', v_id, jsonb_strip_nulls(jsonb_build_object('role', p_role, 'username', v_user,
    'email', nullif(lower(btrim(coalesce(p_email, ''))), ''), 'track', p_track, 'batch', p_batch,
    'permissions', case when p_role = 'admin' then to_jsonb(p_permissions) end,
    'batches', case when p_role = 'admin' then to_jsonb(coalesce(nullif(p_batches, '{}'), array['boys', 'girls'])) end)));
  return v_id;
end;
$$;
revoke all on function public.admin_create_user(text, text, text, text, text, text, text[], text[], text) from public, anon;
grant execute on function public.admin_create_user(text, text, text, text, text, text, text[], text[], text) to authenticated;

-- ---------------------------------------------------------------------
-- Live check in Add / Edit person: is this username valid and free, and what would the name give?
-- Staff only. Returns { valid, available, suggestion }.
-- ---------------------------------------------------------------------
create or replace function public.username_check(p_username text default null, p_name text default null, p_user uuid default null)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v text := nullif(lower(btrim(coalesce(p_username, ''))), ''); v_ok boolean;
begin
  if not public.is_admin() then raise exception 'Only trainers can check usernames.'; end if;
  v_ok := v is not null and v ~ '^[a-z0-9_][a-z0-9._]{1,28}[a-z0-9_]$' and position('..' in v) = 0;
  return jsonb_build_object(
    'valid', v_ok,
    'available', v_ok and not exists (select 1 from public.profiles where lower(username) = v and id is distinct from p_user),
    'suggestion', case when coalesce(btrim(p_name), '') <> '' then public._username_free(public._username_base(p_name), p_user) end);
end;
$$;
revoke all on function public.username_check(text, text, uuid) from public, anon;
grant execute on function public.username_check(text, text, uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Edit person: change the username and/or the email (empty email = sign in by username only).
-- Students: students.edit + batch scope. Trainers and admins: super admin only.
-- ---------------------------------------------------------------------
create or replace function public.admin_set_login(p_user_id uuid, p_username text, p_email text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  old     public.profiles;
  v_user  text := lower(btrim(coalesce(p_username, '')));
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_auth  text;
begin
  perform public._rate_limit('admin_set_login', 100, interval '1 hour');
  select * into old from public.profiles where id = p_user_id;
  if old.id is null then raise exception 'User not found.'; end if;
  if old.role = 'student' then
    if not public.has_perm('students.edit') then raise exception 'You do not have permission to edit students.'; end if;
    if not public._staff_can_see(p_user_id) then raise exception 'User not found.'; end if;
  elsif not public.is_super_admin() then
    raise exception 'Only the super admin can change a trainer''s username or email.';
  end if;

  perform public._assert_username_ok(v_user);
  if v_user is distinct from old.username then
    if exists (select 1 from public.profiles where lower(username) = v_user and id <> p_user_id) then
      raise exception 'This username is taken. Try another one.';
    end if;
    update public.profiles set username = v_user where id = p_user_id;
  end if;

  if v_email is distinct from old.email then
    if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Please enter a valid email address.'; end if;
    if v_email like '%@' || public._placeholder_domain() then raise exception 'This email address is reserved. Leave the email empty instead.'; end if;
    if v_email is not null and exists (select 1 from auth.users where lower(email) = v_email and id <> p_user_id) then
      raise exception 'A user with this email already exists.';
    end if;
    v_auth := coalesce(v_email, public._placeholder_email(p_user_id));
    update auth.users
       set email = v_auth, email_confirmed_at = coalesce(email_confirmed_at, now()),
           email_change = '', email_change_token_new = '', email_change_token_current = '', updated_at = now()
     where id = p_user_id;
    update auth.identities
       set identity_data = coalesce(identity_data, '{}'::jsonb) || jsonb_build_object('email', v_auth, 'email_verified', true), updated_at = now()
     where user_id = p_user_id and provider = 'email';
    update public.profiles set email = v_email where id = p_user_id;
  end if;

  if v_user is distinct from old.username or v_email is distinct from old.email then
    perform public._audit('user.login', p_user_id, jsonb_strip_nulls(jsonb_build_object(
      'username', case when v_user is distinct from old.username then jsonb_build_array(old.username, v_user) end,
      'email', case when v_email is distinct from old.email then jsonb_build_array(old.email, v_email) end)));
  end if;
exception when unique_violation then
  raise exception 'This username or email is already used by another account.';
end;
$$;
revoke all on function public.admin_set_login(uuid, text, text) from public, anon;
grant execute on function public.admin_set_login(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- admin_overview: same as before plus the username
-- ---------------------------------------------------------------------
drop function if exists public.admin_overview();
create function public.admin_overview()
returns table(id uuid, email text, full_name text, role text, track_id text, batch text, is_active boolean,
              created_at timestamptz, last_seen_at timestamptz, done_ids text[], pending_count integer,
              changes_count integer, last_activity timestamptz, touches_7d integer, replies_7d integer,
              outreach_days_7d integer, permissions text[], batches text[], avatar_version integer, username text)
language plpgsql stable security definer set search_path = ''
as $$
declare v_ids uuid[] := public._my_student_ids();
begin
  if not public.is_admin() then raise exception 'Only trainers can view the overview.'; end if;
  return query
  select p.id, p.email, p.full_name, p.role, p.track_id, p.batch, p.is_active, p.created_at, p.last_seen_at,
         coalesce(tp.done_ids, '{}'::text[]), coalesce(tp.pending_count, 0), coalesce(tp.changes_count, 0),
         greatest(tp.last_activity, ol.last_activity),
         coalesce(ol.touches, 0), coalesce(ol.replies, 0), coalesce(ol.days, 0),
         p.permissions, case when p.role = 'admin' then p.batches end, p.avatar_version, p.username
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
$$;
revoke all on function public.admin_overview() from public, anon;
grant execute on function public.admin_overview() to authenticated;

-- ---------------------------------------------------------------------
-- Sign-in by username (used only by the "login" Edge Function, with the service role)
-- Failed attempts are counted per IP (hashed in the function, never stored raw) and per username.
-- Limits: 30 failures per IP and 8 per username in 15 minutes. A success clears that username's count.
-- ---------------------------------------------------------------------
create table if not exists public.login_failures (
  key text not null check (char_length(key) <= 80),
  at  timestamptz not null default now()
);
create index if not exists login_failures_key_at on public.login_failures (key, at);
alter table public.login_failures enable row level security;
revoke all on public.login_failures from public, anon, authenticated;

create or replace function public.login_lookup(p_username text, p_ip text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v text := left(lower(btrim(coalesce(p_username, ''))), 64); v_email text;
begin
  if (select count(*) from public.login_failures where key = 'ip:' || left(p_ip, 64) and at > now() - interval '15 minutes') >= 30 then
    return jsonb_build_object('limited', true);
  end if;
  if (select count(*) from public.login_failures where key = 'u:' || v and at > now() - interval '15 minutes') >= 8 then
    return jsonb_build_object('limited', true);
  end if;
  select u.email into v_email from public.profiles p join auth.users u on u.id = p.id where lower(p.username) = v;
  return jsonb_build_object('limited', false, 'email', v_email);
end;
$$;

create or replace function public.login_result(p_username text, p_ip text, p_ok boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare v text := left(lower(btrim(coalesce(p_username, ''))), 64);
begin
  if p_ok then
    delete from public.login_failures where key = 'u:' || v;
  else
    insert into public.login_failures (key) values ('ip:' || left(p_ip, 64)), ('u:' || v);
    delete from public.login_failures where at < now() - interval '1 day';
  end if;
end;
$$;
revoke all on function public.login_lookup(text, text) from public, anon, authenticated;
revoke all on function public.login_result(text, text, boolean) from public, anon, authenticated;
grant execute on function public.login_lookup(text, text) to service_role;
grant execute on function public.login_result(text, text, boolean) to service_role;

notify pgrst, 'reload schema';
