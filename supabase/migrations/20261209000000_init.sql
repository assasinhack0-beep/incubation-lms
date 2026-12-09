-- =====================================================================
-- Incubation LMS — complete backend (tables, security, admin functions)
-- Paste this whole file into Supabase → SQL Editor → Run. Safe to re-run.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------

create table if not exists public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  email         text not null,
  full_name     text not null check (char_length(full_name) between 1 and 80),
  role          text not null default 'student' check (role in ('admin', 'student')),
  track_id      text check (track_id in ('web','marketing','design','ai-engineer','automation','app','branding','content')),
  batch         text check (batch in ('boys', 'girls')),
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz
);

create index if not exists profiles_role_idx on public.profiles (role);

create table if not exists public.task_progress (
  student_id   uuid not null references public.profiles (id) on delete cascade,
  task_id      text not null check (char_length(task_id) <= 80),
  level_id     text not null check (char_length(level_id) <= 60),
  status       text not null check (status in ('done', 'submitted', 'approved', 'changes_requested')),
  proof        text check (char_length(proof) <= 4000),
  feedback     text check (char_length(feedback) <= 2000),
  reviewed_by  uuid references public.profiles (id) on delete set null,
  reviewed_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  primary key (student_id, task_id)
);

-- Review queue lookups only touch pending rows.
create index if not exists task_progress_pending_idx
  on public.task_progress (updated_at) where status = 'submitted';

create table if not exists public.outreach_logs (
  student_id         uuid not null references public.profiles (id) on delete cascade,
  day                date not null,
  linkedin_requests  int not null default 0 check (linkedin_requests between 0 and 500),
  linkedin_dms       int not null default 0 check (linkedin_dms between 0 and 500),
  social_dms         int not null default 0 check (social_dms between 0 and 500),
  emails             int not null default 0 check (emails between 0 and 500),
  followups          int not null default 0 check (followups between 0 and 500),
  proposals          int not null default 0 check (proposals between 0 and 500),
  replies            int not null default 0 check (replies between 0 and 500),
  calls              int not null default 0 check (calls between 0 and 100),
  clients            int not null default 0 check (clients between 0 and 50),
  notes              text check (char_length(notes) <= 1000),
  updated_at         timestamptz not null default now(),
  primary key (student_id, day),
  check (day <= (now() at time zone 'utc')::date + 1)
);

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin' and is_active
  );
$$;


-- Paused (inactive) accounts can still sign in but cannot write anything.
create or replace function public.is_active_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and is_active);
$$;

-- ---------------------------------------------------------------------
-- Row Level Security
-- (auth.uid() / is_admin() are wrapped in SELECT so Postgres evaluates
--  them once per query instead of once per row.)
-- ---------------------------------------------------------------------

alter table public.profiles      enable row level security;
alter table public.task_progress enable row level security;
alter table public.outreach_logs enable row level security;

drop policy if exists "profiles: read own or admin" on public.profiles;
create policy "profiles: read own or admin" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: update own" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Students may only change their own name; everything else goes through admin functions.
revoke update on public.profiles from authenticated;
grant update (full_name) on public.profiles to authenticated;
revoke insert, delete on public.profiles from authenticated, anon;

drop policy if exists "progress: read own or admin" on public.task_progress;
create policy "progress: read own or admin" on public.task_progress
  for select to authenticated
  using (student_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "progress: student writes own" on public.task_progress;
create policy "progress: student writes own" on public.task_progress
  for insert to authenticated
  with check ((student_id = (select auth.uid()) and (select public.is_active_member())) or (select public.is_admin()));

drop policy if exists "progress: update own or admin" on public.task_progress;
create policy "progress: update own or admin" on public.task_progress
  for update to authenticated
  using (student_id = (select auth.uid()) or (select public.is_admin()))
  with check ((student_id = (select auth.uid()) and (select public.is_active_member())) or (select public.is_admin()));

drop policy if exists "progress: delete own unapproved or admin" on public.task_progress;
create policy "progress: delete own unapproved or admin" on public.task_progress
  for delete to authenticated
  using (
    (student_id = (select auth.uid()) and status in ('done', 'submitted'))
    or (select public.is_admin())
  );

drop policy if exists "outreach: read own or admin" on public.outreach_logs;
create policy "outreach: read own or admin" on public.outreach_logs
  for select to authenticated
  using (student_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "outreach: insert own" on public.outreach_logs;
create policy "outreach: insert own" on public.outreach_logs
  for insert to authenticated
  with check (student_id = (select auth.uid()) and (select public.is_active_member()));

drop policy if exists "outreach: update own" on public.outreach_logs;
create policy "outreach: update own" on public.outreach_logs
  for update to authenticated
  using (student_id = (select auth.uid()))
  with check (student_id = (select auth.uid()) and (select public.is_active_member()));

drop policy if exists "outreach: delete own" on public.outreach_logs;
create policy "outreach: delete own" on public.outreach_logs
  for delete to authenticated
  using (student_id = (select auth.uid()));

revoke all on public.profiles, public.task_progress, public.outreach_logs from anon;

-- ---------------------------------------------------------------------
-- Integrity triggers: students can never approve their own work.
-- ---------------------------------------------------------------------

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
    if tg_op = 'UPDATE' and old.status = 'approved' then
      raise exception 'This task is already approved and locked.';
    end if;
    if new.status not in ('done', 'submitted') then
      raise exception 'Students can only mark tasks done or submit them for review.';
    end if;
    if new.status = 'submitted' and coalesce(btrim(new.proof), '') = '' then
      raise exception 'Please add your proof (link or answer) before submitting.';
    end if;
    new.student_id  := (select auth.uid());
    new.reviewed_by := case when tg_op = 'UPDATE' then old.reviewed_by end;
    new.reviewed_at := case when tg_op = 'UPDATE' then old.reviewed_at end;
    new.feedback    := case when tg_op = 'UPDATE' then old.feedback end;
  else
    if new.status in ('approved', 'changes_requested')
       and (tg_op = 'INSERT' or new.status is distinct from old.status or new.feedback is distinct from old.feedback) then
      new.reviewed_by := (select auth.uid());
      new.reviewed_at := now();
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists task_progress_guard on public.task_progress;
create trigger task_progress_guard
  before insert or update on public.task_progress
  for each row execute function public.task_progress_guard();

create or replace function public.outreach_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists outreach_touch on public.outreach_logs;
create trigger outreach_touch
  before insert or update on public.outreach_logs
  for each row execute function public.outreach_touch();

-- ---------------------------------------------------------------------
-- Internal: create a confirmed email/password user (no email sending needed)
-- ---------------------------------------------------------------------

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
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Please enter a valid email address.';
  end if;
  if char_length(coalesce(p_password, '')) < 8 then
    raise exception 'Password must be at least 8 characters.';
  end if;
  if coalesce(btrim(p_full_name), '') = '' then
    raise exception 'Full name is required.';
  end if;
  if p_role not in ('admin', 'student') then
    raise exception 'Role must be admin or student.';
  end if;
  if p_role = 'student' and p_track is null then
    raise exception 'Please assign a field (track) to the student.';
  end if;
  if exists (select 1 from auth.users where email = v_email) then
    raise exception 'A user with this email already exists.';
  end if;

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

  insert into auth.identities (
    id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at
  ) values (
    gen_random_uuid(), v_id::text, v_id,
    jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true),
    'email', now(), now(), now()
  );

  insert into public.profiles (id, email, full_name, role, track_id, batch)
  values (v_id, v_email, btrim(p_full_name), p_role, p_track, p_batch);

  return v_id;
end;
$$;

revoke all on function public._create_auth_user(text, text, text, text, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Admin functions (each checks is_admin() itself)
-- ---------------------------------------------------------------------

create or replace function public.admin_create_user(
  p_email text, p_password text, p_full_name text,
  p_role text default 'student', p_track text default null, p_batch text default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Only admins can add users.'; end if;
  return public._create_auth_user(p_email, p_password, p_full_name, p_role, p_track, p_batch);
end;
$$;

create or replace function public.admin_set_password(p_user_id uuid, p_password text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Only admins can reset passwords.'; end if;
  if char_length(coalesce(p_password, '')) < 8 then
    raise exception 'Password must be at least 8 characters.';
  end if;
  update auth.users
     set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')),
         updated_at = now()
   where id = p_user_id;
  if not found then raise exception 'User not found.'; end if;
end;
$$;

create or replace function public.admin_update_user(
  p_user_id uuid, p_full_name text, p_role text, p_track text, p_batch text, p_is_active boolean
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Only admins can edit users.'; end if;
  if p_user_id = (select auth.uid()) and (p_role <> 'admin' or not p_is_active) then
    raise exception 'You cannot remove your own admin access.';
  end if;
  if p_role = 'student' and p_track is null then
    raise exception 'Please assign a field (track) to the student.';
  end if;
  update public.profiles
     set full_name = btrim(p_full_name),
         role = p_role,
         track_id = p_track,
         batch = p_batch,
         is_active = p_is_active
   where id = p_user_id;
  if not found then raise exception 'User not found.'; end if;
end;
$$;

create or replace function public.admin_delete_user(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Only admins can delete users.'; end if;
  if p_user_id = (select auth.uid()) then raise exception 'You cannot delete yourself.'; end if;
  delete from auth.users where id = p_user_id;
end;
$$;

-- One round-trip for the whole admin dashboard.
create or replace function public.admin_overview()
returns table (
  id uuid, email text, full_name text, role text, track_id text, batch text,
  is_active boolean, created_at timestamptz, last_seen_at timestamptz,
  done_ids text[], pending_count int, changes_count int,
  last_activity timestamptz, touches_7d int, replies_7d int, outreach_days_7d int
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Only admins can view the overview.'; end if;
  return query
  select p.id, p.email, p.full_name, p.role, p.track_id, p.batch, p.is_active, p.created_at, p.last_seen_at,
         coalesce(tp.done_ids, '{}'::text[]),
         coalesce(tp.pending_count, 0),
         coalesce(tp.changes_count, 0),
         greatest(tp.last_activity, ol.last_activity),
         coalesce(ol.touches, 0), coalesce(ol.replies, 0), coalesce(ol.days, 0)
    from public.profiles p
    left join lateral (
      select array_agg(t.task_id) filter (where t.status in ('done', 'approved')) as done_ids,
             (count(*) filter (where t.status = 'submitted'))::int as pending_count,
             (count(*) filter (where t.status = 'changes_requested'))::int as changes_count,
             max(t.updated_at) as last_activity
        from public.task_progress t
       where t.student_id = p.id
    ) tp on true
    left join lateral (
      select sum(o.linkedin_requests + o.linkedin_dms + o.social_dms + o.emails + o.followups + o.proposals)::int as touches,
             sum(o.replies)::int as replies,
             count(*)::int as days,
             max(o.updated_at) as last_activity
        from public.outreach_logs o
       where o.student_id = p.id and o.day > current_date - 7
    ) ol on true
   order by p.role, p.full_name;
end;
$$;

-- Throttled "last seen" ping (writes at most every 10 minutes).
create or replace function public.touch_last_seen()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.profiles
     set last_seen_at = now()
   where id = (select auth.uid())
     and (last_seen_at is null or last_seen_at < now() - interval '10 minutes');
$$;

revoke all on function public.admin_create_user(text, text, text, text, text, text) from public, anon;
revoke all on function public.admin_set_password(uuid, text) from public, anon;
revoke all on function public.admin_update_user(uuid, text, text, text, text, boolean) from public, anon;
revoke all on function public.admin_delete_user(uuid) from public, anon;
revoke all on function public.admin_overview() from public, anon;
revoke all on function public.touch_last_seen() from public, anon;
revoke all on function public.is_admin() from public, anon;
revoke all on function public.is_active_member() from public, anon;
grant execute on function public.admin_create_user(text, text, text, text, text, text) to authenticated;
grant execute on function public.admin_set_password(uuid, text) to authenticated;
grant execute on function public.admin_update_user(uuid, text, text, text, text, boolean) to authenticated;
grant execute on function public.admin_delete_user(uuid) to authenticated;
grant execute on function public.admin_overview() to authenticated;
grant execute on function public.touch_last_seen() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_active_member() to authenticated;

-- ---------------------------------------------------------------------
-- First admin. Run from the SQL Editor only (not callable from the app):
--   select public.bootstrap_admin('you@example.com', 'a-strong-password', 'Your Name');
-- ---------------------------------------------------------------------

create or replace function public.bootstrap_admin(p_email text, p_password text, p_full_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  return public._create_auth_user(p_email, p_password, p_full_name, 'admin', null, null);
end;
$$;

revoke all on function public.bootstrap_admin(text, text, text) from public, anon, authenticated;
