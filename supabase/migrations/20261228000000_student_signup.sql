-- =====================================================================
-- Incubation LMS — Item 22: students create their own accounts (on/off switch)
-- =====================================================================
-- * The super admin turns sign-up on and off (default OFF), with an optional join code (default ON,
--   6 characters, shared in class), optional approval (default ON) and the fields/batches offered.
-- * Supabase Auth public sign-ups stay OFF. Accounts are made by the "signup" Edge Function with the
--   service role, through signup_check / signup_create below, which check everything again here:
--   sign-up on, join code, username and password rules, field and batch offered, limits per IP (hashed
--   in the function, never stored raw) and overall.
-- * With approval on, a new account is "pending" (profiles.signup = 'pending', is_active = false): it can
--   sign in, but row level security gives it nothing except its own profile, and the student functions
--   refuse inactive accounts. Trainers who can add students in that batch (and the super admin) get a push
--   and approve (optionally fixing name, username, field, batch) or reject (the account is deleted).
-- * Every account made here is marked profiles.signup = 'self' once active ("Self sign-up" in People).
-- Safe to run more than once.
-- =====================================================================

alter table public.profiles add column if not exists signup text;
alter table public.profiles drop constraint if exists profiles_signup_check;
alter table public.profiles add constraint profiles_signup_check check (signup in ('pending', 'self'));
grant select (signup) on public.profiles to authenticated;

alter table public.profiles drop constraint if exists profiles_notify_off_check;
alter table public.profiles add constraint profiles_notify_off_check
  check (notify_off <@ '{attendance,streak,review,level,announcement,submissions,summary,leave,watch,signup}'::text[]);

-- ---------------------------------------------------------------------
-- Settings (one row). No direct access: super admin RPCs below, plus the tiny public signup_status().
-- ---------------------------------------------------------------------
create or replace function public._signup_new_code() returns text
language sql volatile set search_path = ''
as $$
  -- 6 characters without look-alikes (no 0/O, 1/I/L).
  select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + (get_byte(b, i) % 31), 1), '')
    from (select extensions.gen_random_bytes(6) as b) r, generate_series(0, 5) as i
$$;

create table if not exists public.signup_settings (
  id            int primary key default 1 check (id = 1),
  open          boolean not null default false,
  code_required boolean not null default true,
  code          text not null default public._signup_new_code() check (code ~ '^[A-Z0-9]{4,20}$'),
  approval      boolean not null default true,
  tracks        text[] not null default '{web,marketing,design,ai-engineer,automation,app,branding,content}'
                check (cardinality(tracks) >= 1 and tracks <@ '{web,marketing,design,ai-engineer,automation,app,branding,content}'::text[]),
  batches       text[] not null default '{boys,girls}' check (cardinality(batches) >= 1 and batches <@ '{boys,girls}'::text[]),
  updated_at    timestamptz not null default now()
);
insert into public.signup_settings (id) values (1) on conflict (id) do nothing;
alter table public.signup_settings enable row level security;
revoke all on public.signup_settings from public, anon, authenticated;

-- What the sign-in page needs: is sign-up on, is a code needed, and (only while on) what the form offers.
create or replace function public.signup_status() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when s.open
    then jsonb_build_object('open', true, 'code_required', s.code_required, 'tracks', to_jsonb(s.tracks), 'batches', to_jsonb(s.batches))
    else jsonb_build_object('open', false) end
    from public.signup_settings s where s.id = 1
$$;
revoke all on function public.signup_status() from public;
grant execute on function public.signup_status() to anon, authenticated;

create or replace function public.signup_settings_get() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare s public.signup_settings;
begin
  if not public.is_super_admin() then raise exception 'Only the super admin can change student sign-up.'; end if;
  select * into s from public.signup_settings where id = 1;
  return jsonb_build_object('open', s.open, 'code_required', s.code_required, 'code', s.code, 'approval', s.approval,
                            'tracks', to_jsonb(s.tracks), 'batches', to_jsonb(s.batches));
end;
$$;
revoke all on function public.signup_settings_get() from public, anon;
grant execute on function public.signup_settings_get() to authenticated;

-- p: { open, code_required, code, approval, tracks, batches }; missing keys keep their value.
-- p.code = 'new' makes a fresh random code.
create or replace function public.signup_settings_save(p jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare old public.signup_settings; v public.signup_settings; v_code text;
begin
  if not public.is_super_admin() then raise exception 'Only the super admin can change student sign-up.'; end if;
  perform public._rate_limit('signup_settings_save', 60, interval '1 hour');
  select * into old from public.signup_settings where id = 1 for update;
  v := old;
  if p ? 'open' then v.open := coalesce((p->>'open')::boolean, old.open); end if;
  if p ? 'code_required' then v.code_required := coalesce((p->>'code_required')::boolean, old.code_required); end if;
  if p ? 'approval' then v.approval := coalesce((p->>'approval')::boolean, old.approval); end if;
  if p ? 'code' then
    v_code := upper(regexp_replace(coalesce(p->>'code', ''), '\s', '', 'g'));
    if v_code = 'NEW' then v_code := public._signup_new_code(); end if;
    if v_code !~ '^[A-Z0-9]{4,20}$' then raise exception 'A join code is 4 to 20 letters or digits.'; end if;
    v.code := v_code;
  end if;
  if p ? 'tracks' then
    v.tracks := array(select distinct jsonb_array_elements_text(p->'tracks') order by 1);
    if cardinality(v.tracks) = 0 then raise exception 'Offer at least one field.'; end if;
  end if;
  if p ? 'batches' then
    v.batches := array(select distinct jsonb_array_elements_text(p->'batches') order by 1);
    if cardinality(v.batches) = 0 then raise exception 'Offer at least one batch.'; end if;
  end if;
  update public.signup_settings
     set open = v.open, code_required = v.code_required, code = v.code, approval = v.approval,
         tracks = v.tracks, batches = v.batches, updated_at = now()
   where id = 1;
  if row(old.open, old.code_required, old.code, old.approval, old.tracks, old.batches)
     is distinct from row(v.open, v.code_required, v.code, v.approval, v.tracks, v.batches) then
    perform public._audit('signup.settings', null, jsonb_strip_nulls(jsonb_build_object(
      'open', case when old.open is distinct from v.open then to_jsonb(v.open) end,
      'code_required', case when old.code_required is distinct from v.code_required then to_jsonb(v.code_required) end,
      'code', case when old.code is distinct from v.code then 'changed' end,          -- never the code itself
      'approval', case when old.approval is distinct from v.approval then to_jsonb(v.approval) end,
      'tracks', case when old.tracks is distinct from v.tracks then to_jsonb(v.tracks) end,
      'batches', case when old.batches is distinct from v.batches then to_jsonb(v.batches) end)));
  end if;
  return public.signup_settings_get();
exception when check_violation then
  raise exception 'Unknown field or batch.';
end;
$$;
revoke all on function public.signup_settings_save(jsonb) from public, anon;
grant execute on function public.signup_settings_save(jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- Limits for the public form (used only by the Edge Function, service role)
-- Per IP hash: 20 failed tries in 15 min, 40 lookups a minute, 60 new accounts an hour (a class on one Wi-Fi).
-- Overall: 300 new accounts an hour, 1000 failed tries in 15 min.
-- ---------------------------------------------------------------------
create table if not exists public.signup_attempts (
  key  text not null check (char_length(key) <= 80),
  kind text not null check (kind in ('fail', 'check', 'create')),
  at   timestamptz not null default now()
);
create index if not exists signup_attempts_key_at on public.signup_attempts (key, kind, at);
alter table public.signup_attempts enable row level security;
revoke all on public.signup_attempts from public, anon, authenticated;

create or replace function public._signup_limited(p_ip text, p_kind text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select (select count(*) from public.signup_attempts where key = 'ip:' || p_ip and kind = 'fail' and at > now() - interval '15 minutes') >= 20
      or (select count(*) from public.signup_attempts where key = 'all' and kind = 'fail' and at > now() - interval '15 minutes') >= 1000
      or (p_kind = 'check' and (select count(*) from public.signup_attempts where key = 'ip:' || p_ip and kind = 'check' and at > now() - interval '1 minute') >= 40)
      or (p_kind = 'create' and (select count(*) from public.signup_attempts where key = 'ip:' || p_ip and kind = 'create' and at > now() - interval '1 hour') >= 60)
      or (p_kind = 'create' and (select count(*) from public.signup_attempts where key = 'all' and kind = 'create' and at > now() - interval '1 hour') >= 300)
$$;

create or replace function public._signup_note(p_ip text, p_kind text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.signup_attempts (key, kind) values ('ip:' || p_ip, p_kind);
  if p_kind <> 'check' then insert into public.signup_attempts (key, kind) values ('all', p_kind); end if;
  if random() < 0.05 then delete from public.signup_attempts where at < now() - interval '1 day'; end if;
end;
$$;

-- Sign-up on and the code right? (Same answer for "off" and "wrong code".)
create or replace function public._signup_gate(p_code text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select s.open and (not s.code_required or upper(btrim(coalesce(p_code, ''))) = s.code)
    from public.signup_settings s where s.id = 1
$$;

-- Live username check on the form: { error } or { valid, available, suggestion }.
create or replace function public.signup_check(p_ip text, p_code text, p_username text, p_name text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_ip text := left(coalesce(p_ip, ''), 64); v text := nullif(lower(btrim(coalesce(p_username, ''))), ''); v_ok boolean;
begin
  if public._signup_limited(v_ip, 'check') then return jsonb_build_object('error', 'rate_limited'); end if;
  if not public._signup_gate(p_code) then
    perform public._signup_note(v_ip, 'fail');
    return jsonb_build_object('error', 'closed');
  end if;
  perform public._signup_note(v_ip, 'check');
  v_ok := v is not null and v ~ '^[a-z0-9_][a-z0-9._]{1,28}[a-z0-9_]$' and position('..' in v) = 0;
  return jsonb_build_object(
    'valid', v_ok,
    'available', v_ok and not exists (select 1 from public.profiles where lower(username) = v),
    'suggestion', case when char_length(btrim(coalesce(p_name, ''))) between 2 and 80
                       then public._username_free(public._username_base(left(p_name, 80))) end);
end;
$$;

-- Make the account. Returns { error, message? } or { id, email, pending }. The email (real or the internal
-- placeholder) goes back to the Edge Function only, which signs the new student in and never returns it.
create or replace function public.signup_create(
  p_ip text, p_code text, p_full_name text, p_username text, p_password text, p_email text, p_track text, p_batch text
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  s      public.signup_settings;
  v_ip   text := left(coalesce(p_ip, ''), 64);
  v_name text := btrim(regexp_replace(coalesce(p_full_name, ''), '\s+', ' ', 'g'));
  v_user text := lower(btrim(coalesce(p_username, '')));
  v_id   uuid;
  v_msg  text;
  v_staff uuid;
begin
  if public._signup_limited(v_ip, 'create') then return jsonb_build_object('error', 'rate_limited'); end if;
  select * into s from public.signup_settings where id = 1;
  if not public._signup_gate(p_code) then
    perform public._signup_note(v_ip, 'fail');
    return jsonb_build_object('error', 'closed');
  end if;

  begin
    if char_length(v_name) < 2 or char_length(v_name) > 80 then raise exception 'Please enter your full name.'; end if;
    perform public._assert_username_ok(v_user);
    perform public._assert_password_ok(p_password);
    if p_password !~ '[a-z]' or p_password !~ '[A-Z]' or p_password !~ '[0-9]' then
      raise exception 'Password needs an uppercase letter, a lowercase letter and a number.';
    end if;
    if p_track is null or not (p_track = any (s.tracks)) then raise exception 'Pick one of the fields offered.'; end if;
    if p_batch is null or not (p_batch = any (s.batches)) then raise exception 'Pick one of the batches offered.'; end if;
    if exists (select 1 from public.profiles where lower(username) = v_user) then raise exception 'This username is taken. Try another one.'; end if;
    if nullif(btrim(coalesce(p_email, '')), '') is not null
       and exists (select 1 from auth.users where lower(email) = lower(btrim(p_email))) then
      raise exception 'This email cannot be used. Leave it empty or use another one.';
    end if;
    v_id := public._create_auth_user(p_email, p_password, v_name, 'student', p_track, p_batch, v_user);
  exception when others then
    v_msg := sqlerrm;
    perform public._signup_note(v_ip, 'fail');
    if v_msg like 'A user with this email%' or v_msg like 'This username or email%' then
      v_msg := 'This username or email cannot be used. Try another one.';
    end if;
    return jsonb_build_object('error', 'invalid', 'message', v_msg);
  end;

  update public.profiles set signup = case when s.approval then 'pending' else 'self' end, is_active = not s.approval
   where id = v_id;
  perform public._signup_note(v_ip, 'create');
  insert into public.audit_log (actor_id, actor_name, action, target_id, target_name, details)
  values (v_id, v_name, 'signup.create', v_id, null,  -- shown as "<name> signed up"
          jsonb_build_object('username', v_user, 'track', p_track, 'batch', p_batch, 'approval', s.approval));

  -- Tell the trainers who can add students in this batch, and the super admin.
  for v_staff in select w.u from public._staff_with('students.create') as w(u) loop
    if public._scope_ok(v_staff, v_id) then
      perform public._notify(v_staff, 'signup',
        case when s.approval then 'New sign-up to approve: ' else 'New student joined: ' end || v_name,
        v_user || ' · ' || initcap(p_batch) || case when s.approval then ' · tap to approve or reject' else '' end,
        '/admin/users?tab=signups', 'signup:' || v_id);
    end if;
  end loop;

  return jsonb_build_object('id', v_id, 'pending', s.approval,
                            'email', (select email from auth.users where id = v_id));
end;
$$;

revoke all on function public._signup_limited(text, text) from public, anon, authenticated;
revoke all on function public._signup_note(text, text) from public, anon, authenticated;
revoke all on function public._signup_gate(text) from public, anon, authenticated;
revoke all on function public._signup_new_code() from public, anon, authenticated;
revoke all on function public.signup_check(text, text, text, text) from public, anon, authenticated;
revoke all on function public.signup_create(text, text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.signup_check(text, text, text, text) to service_role;
grant execute on function public.signup_create(text, text, text, text, text, text, text, text) to service_role;

-- ---------------------------------------------------------------------
-- Pending accounts get nothing but their own profile (row level security, every table).
-- A restrictive policy is ANDed with all others, so no existing "read own" rule can let them through.
-- ---------------------------------------------------------------------
create or replace function public._not_pending() returns boolean
language sql stable security definer set search_path = ''
as $$ select not exists (select 1 from public.profiles where id = (select auth.uid()) and signup = 'pending') $$;
revoke all on function public._not_pending() from public, anon;
grant execute on function public._not_pending() to authenticated;

do $$
declare t record;
begin
  for t in select c.relname from pg_class c
            where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relrowsecurity loop
    execute format('drop policy if exists "pending: nothing" on public.%I', t.relname);
    if t.relname = 'profiles' then
      execute 'create policy "pending: nothing" on public.profiles as restrictive for all to authenticated
               using (id = (select auth.uid()) or (select public._not_pending()))
               with check ((select public._not_pending()))';
    elsif t.relname <> 'push_subscriptions' then  -- own devices only anyway; lets them get the "approved" push
      execute format('create policy "pending: nothing" on public.%I as restrictive for all to authenticated
                      using ((select public._not_pending())) with check ((select public._not_pending()))', t.relname);
    end if;
  end loop;
end $$;
drop policy if exists "pending: nothing" on storage.objects;
create policy "pending: nothing" on storage.objects as restrictive for all to authenticated
  using ((select public._not_pending())) with check ((select public._not_pending()));

-- A pending student may turn on notifications on the waiting screen (to hear about the approval).
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare uid uuid := (select auth.uid());
begin
  perform public._rate_limit('save_push_subscription', 20, interval '1 hour');
  if uid is null or not (public.is_active_member() or not public._not_pending()) then raise exception 'Not signed in.'; end if;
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
$$;

-- ---------------------------------------------------------------------
-- Approving: staff who can add students, in their batch (super admin: all)
-- ---------------------------------------------------------------------
create or replace function public.signup_pending() returns table(
  id uuid, full_name text, username text, email text, track_id text, batch text, created_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.has_perm('students.create') then return; end if;
  return query
  select p.id, p.full_name, p.username, p.email, p.track_id, p.batch, p.created_at
    from public.profiles p
   where p.signup = 'pending' and p.id = any (public._my_student_ids())
   order by p.created_at;
end;
$$;
revoke all on function public.signup_pending() from public, anon;
grant execute on function public.signup_pending() to authenticated;

create or replace function public.signup_decide(
  p_user uuid, p_approve boolean, p_full_name text default null, p_username text default null,
  p_track text default null, p_batch text default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  old    public.profiles;
  v_name text;
  v_user text;
  v_track text;
  v_batch text;
begin
  perform public._rate_limit('signup_decide', 300, interval '1 hour');
  if not public.has_perm('students.create') then raise exception 'You do not have permission to approve sign-ups.'; end if;
  select * into old from public.profiles where id = p_user and signup = 'pending';
  if old.id is null or not public._staff_can_see(p_user) then raise exception 'This sign-up is no longer waiting.'; end if;

  if not coalesce(p_approve, false) then
    perform public._audit('signup.reject', p_user, jsonb_build_object('name', old.full_name, 'username', old.username,
                                                                       'track', old.track_id, 'batch', old.batch));
    delete from auth.users where id = p_user;
    return;
  end if;

  v_name  := coalesce(nullif(btrim(regexp_replace(coalesce(p_full_name, ''), '\s+', ' ', 'g')), ''), old.full_name);
  v_user  := coalesce(nullif(lower(btrim(coalesce(p_username, ''))), ''), old.username);
  v_track := coalesce(p_track, old.track_id);
  v_batch := coalesce(p_batch, old.batch);
  if char_length(v_name) > 80 then raise exception 'The name is too long.'; end if;
  perform public._assert_username_ok(v_user);
  if v_user <> old.username and exists (select 1 from public.profiles where lower(username) = v_user and id <> p_user) then
    raise exception 'This username is taken. Try another one.';
  end if;
  perform public._assert_batch_in_scope(v_batch);

  update public.profiles
     set full_name = v_name, username = v_user, track_id = v_track, batch = v_batch, is_active = true, signup = 'self'
   where id = p_user;
  perform public._audit('signup.approve', p_user, jsonb_strip_nulls(jsonb_build_object(
    'name', case when v_name is distinct from old.full_name then jsonb_build_array(old.full_name, v_name) end,
    'username', case when v_user is distinct from old.username then jsonb_build_array(old.username, v_user) end,
    'track', case when v_track is distinct from old.track_id then jsonb_build_array(old.track_id, v_track) end,
    'batch', case when v_batch is distinct from old.batch then jsonb_build_array(old.batch, v_batch) end)));
  perform public._notify(p_user, 'signup', 'You are in!', 'Your trainer approved your account. Your roadmap is ready.', '/app', 'signup:' || p_user);
exception
  when check_violation then raise exception 'Unknown field or batch.';
  when unique_violation then raise exception 'This username is taken. Try another one.';
end;
$$;
revoke all on function public.signup_decide(uuid, boolean, text, text, text, text) from public, anon;
grant execute on function public.signup_decide(uuid, boolean, text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- admin_overview: same as item 19 plus "signup"; pending sign-ups are listed on their own tab instead.
-- ---------------------------------------------------------------------
drop function if exists public.admin_overview();
create function public.admin_overview()
returns table(id uuid, email text, full_name text, role text, track_id text, batch text, is_active boolean,
              created_at timestamptz, last_seen_at timestamptz, done_ids text[], pending_count integer,
              changes_count integer, last_activity timestamptz, touches_7d integer, replies_7d integer,
              outreach_days_7d integer, permissions text[], batches text[], avatar_version integer, username text,
              signup text)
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
         p.permissions, case when p.role = 'admin' then p.batches end, p.avatar_version, p.username, p.signup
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
   where (p.role <> 'student' or p.id = any (v_ids)) and p.signup is distinct from 'pending'
   order by p.role, p.full_name;
end;
$$;
revoke all on function public.admin_overview() from public, anon;
grant execute on function public.admin_overview() to authenticated;

notify pgrst, 'reload schema';
