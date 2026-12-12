-- =====================================================================
-- Incubation LMS — Item 23: strict Boys / Girls separation + the batch comes from the join code
-- =====================================================================
-- (a) Sign-up: one join code per batch (each on/off, regenerated on its own). The code decides the batch on the
--     server; the form no longer asks for it. The two codes can never be the same.
--     The "signup" Edge Function is unchanged (it still sends a batch field when given; the database ignores it).
-- (b) Staff isolation: a trainer sees only themselves, the super admin, and trainers who share at least one batch
--     with them (profiles RLS, People list, student report). The super admin sees everyone.
-- (c) Photos: an avatar can be read only by its owner, staff who can see that person (students in scope, trainers
--     per (b)) and the super admin. Students see only their own (the app shows no classmates' photos).
-- Safe to run more than once. Needs 20261228000000_student_signup.sql.
-- =====================================================================

-- ---------------------------------------------------------------------
-- (b) Who may a staff member see? (empty for students)
-- ---------------------------------------------------------------------
create or replace function public._visible_staff_ids() returns uuid[]
language sql stable security definer set search_path = ''
as $$
  select coalesce(array_agg(s.id), '{}')
    from public.profiles me join public.profiles s on s.role in ('admin', 'super_admin')
   where me.id = (select auth.uid()) and me.is_active and me.role in ('admin', 'super_admin') and public._aal_ok()
     and (me.role = 'super_admin' or s.id = me.id or s.role = 'super_admin'
          or (s.role = 'admin' and coalesce(s.batches, array['boys', 'girls']) && coalesce(me.batches, array['boys', 'girls'])))
$$;
revoke all on function public._visible_staff_ids() from public, anon;
grant execute on function public._visible_staff_ids() to authenticated;

drop policy if exists "profiles: read own or admin" on public.profiles;
create policy "profiles: read own or admin" on public.profiles
  for select to authenticated
  using (id = (select auth.uid())
         or id = any ((select public._visible_staff_ids())::uuid[])
         or id = any ((select public._my_student_ids())::uuid[]));

-- People list: same as item 22, but staff limited to the ones I may see.
drop function if exists public.admin_overview();
create function public.admin_overview()
returns table(id uuid, email text, full_name text, role text, track_id text, batch text, is_active boolean,
              created_at timestamptz, last_seen_at timestamptz, done_ids text[], pending_count integer,
              changes_count integer, last_activity timestamptz, touches_7d integer, replies_7d integer,
              outreach_days_7d integer, permissions text[], batches text[], avatar_version integer, username text,
              signup text)
language plpgsql stable security definer set search_path = ''
as $$
declare v_ids uuid[] := public._my_student_ids(); v_staff uuid[] := public._visible_staff_ids();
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
   where (p.id = any (v_staff) or p.id = any (v_ids)) and p.signup is distinct from 'pending'
   order by p.role, p.full_name;
end;
$$;
revoke all on function public.admin_overview() from public, anon;
grant execute on function public.admin_overview() to authenticated;

-- Student report: the reviewer's name only when I may see that trainer (a student moved between batches keeps
-- their history; the other batch's trainer then shows as "A trainer").
create or replace function public.report_student(p_student uuid, p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
                                          'reviewed_at', t.reviewed_at, 'by', coalesce(case when rv.id = any ((select public._visible_staff_ids())::uuid[]) or rv.id is null then rv.full_name else 'A trainer' end, case when t.feedback like '🤖%' then 'AI reviewer' end))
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
                                          'by', case when pl.placed_by is null or pl.placed_by = any ((select public._visible_staff_ids())::uuid[]) then pl.placed_by_name else 'A trainer' end, 'at', pl.created_at, 'added', pl.added, 'removed', pl.removed)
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
$function$;

-- ---------------------------------------------------------------------
-- (c) Photos
-- ---------------------------------------------------------------------
create or replace function public._can_see_avatar(p_name text) returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare v uuid;
begin
  if p_name is null or p_name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
  v := p_name::uuid;
  return v = (select auth.uid()) or public.is_super_admin()
      or v = any (public._visible_staff_ids()) or v = any (public._my_student_ids());
end;
$$;
revoke all on function public._can_see_avatar(text) from public, anon;
grant execute on function public._can_see_avatar(text) to authenticated;

drop policy if exists "avatars: signed-in read" on storage.objects;
drop policy if exists "avatars: own or visible read" on storage.objects;
create policy "avatars: own or visible read" on storage.objects
  for select to authenticated using (bucket_id = 'avatars' and (select public._can_see_avatar(name)));

-- ---------------------------------------------------------------------
-- (a) One join code per batch
-- ---------------------------------------------------------------------
alter table public.signup_settings add column if not exists boys_open boolean not null default true;
alter table public.signup_settings add column if not exists girls_open boolean not null default true;
alter table public.signup_settings add column if not exists boys_code text;
alter table public.signup_settings add column if not exists girls_code text;
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'signup_settings' and column_name = 'code') then
    -- The old single code becomes the Boys code; Girls gets a new one. Both batches stay as offered before.
    execute $q$update public.signup_settings
                  set boys_code = coalesce(boys_code, code),
                      boys_open = 'boys' = any (batches), girls_open = 'girls' = any (batches)$q$;
  end if;
end $$;
update public.signup_settings set boys_code = public._signup_new_code() where boys_code is null;
update public.signup_settings set girls_code = public._signup_new_code() where girls_code is null or girls_code = boys_code;
alter table public.signup_settings alter column boys_code set not null, alter column girls_code set not null;
alter table public.signup_settings alter column boys_code set default public._signup_new_code();
alter table public.signup_settings alter column girls_code set default public._signup_new_code();
alter table public.signup_settings drop constraint if exists signup_settings_codes_check;
alter table public.signup_settings add constraint signup_settings_codes_check
  check (boys_code ~ '^[A-Z0-9]{4,20}$' and girls_code ~ '^[A-Z0-9]{4,20}$' and boys_code <> girls_code);
alter table public.signup_settings drop column if exists code, drop column if exists code_required, drop column if exists batches;

-- Public: on/off (on = switched on and at least one batch code on) and the fields offered. Never a code or a batch.
create or replace function public.signup_status() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when s.open and (s.boys_open or s.girls_open)
    then jsonb_build_object('open', true, 'tracks', to_jsonb(s.tracks))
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
  return jsonb_build_object('open', s.open, 'approval', s.approval, 'tracks', to_jsonb(s.tracks),
                            'boys_open', s.boys_open, 'boys_code', s.boys_code, 'girls_open', s.girls_open, 'girls_code', s.girls_code);
end;
$$;

-- p: { open, approval, tracks, boys_open, boys_code, girls_open, girls_code }; missing keys keep their value.
-- A code of 'new' makes a fresh random one.
drop function if exists public.signup_settings_save(jsonb);
create function public.signup_settings_save(p jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare old public.signup_settings; v public.signup_settings;
  k text;
begin
  if not public.is_super_admin() then raise exception 'Only the super admin can change student sign-up.'; end if;
  perform public._rate_limit('signup_settings_save', 60, interval '1 hour');
  select * into old from public.signup_settings where id = 1 for update;
  v := old;
  if p ? 'open' then v.open := coalesce((p->>'open')::boolean, old.open); end if;
  if p ? 'approval' then v.approval := coalesce((p->>'approval')::boolean, old.approval); end if;
  if p ? 'boys_open' then v.boys_open := coalesce((p->>'boys_open')::boolean, old.boys_open); end if;
  if p ? 'girls_open' then v.girls_open := coalesce((p->>'girls_open')::boolean, old.girls_open); end if;
  foreach k in array array['boys_code', 'girls_code'] loop
    if p ? k then
      declare c text := upper(regexp_replace(coalesce(p->>k, ''), '\s', '', 'g'));
      begin
        if c = 'NEW' then
          loop c := public._signup_new_code(); exit when c not in (old.boys_code, old.girls_code, coalesce(v.boys_code, ''), coalesce(v.girls_code, '')); end loop;
        end if;
        if c !~ '^[A-Z0-9]{4,20}$' then raise exception 'A join code is 4 to 20 letters or digits.'; end if;
        if k = 'boys_code' then v.boys_code := c; else v.girls_code := c; end if;
      end;
    end if;
  end loop;
  if v.boys_code = v.girls_code then raise exception 'The Boys and Girls codes must be different.'; end if;
  if p ? 'tracks' then
    v.tracks := array(select distinct jsonb_array_elements_text(p->'tracks') order by 1);
    if cardinality(v.tracks) = 0 then raise exception 'Offer at least one field.'; end if;
  end if;
  update public.signup_settings
     set open = v.open, approval = v.approval, tracks = v.tracks, boys_open = v.boys_open, girls_open = v.girls_open,
         boys_code = v.boys_code, girls_code = v.girls_code, updated_at = now()
   where id = 1;
  if row(old.open, old.approval, old.tracks, old.boys_open, old.girls_open, old.boys_code, old.girls_code)
     is distinct from row(v.open, v.approval, v.tracks, v.boys_open, v.girls_open, v.boys_code, v.girls_code) then
    perform public._audit('signup.settings', null, jsonb_strip_nulls(jsonb_build_object(
      'open', case when old.open is distinct from v.open then to_jsonb(v.open) end,
      'approval', case when old.approval is distinct from v.approval then to_jsonb(v.approval) end,
      'tracks', case when old.tracks is distinct from v.tracks then to_jsonb(v.tracks) end,
      'boys_open', case when old.boys_open is distinct from v.boys_open then to_jsonb(v.boys_open) end,
      'girls_open', case when old.girls_open is distinct from v.girls_open then to_jsonb(v.girls_open) end,
      'boys_code', case when old.boys_code is distinct from v.boys_code then 'changed' end,     -- never the code itself
      'girls_code', case when old.girls_code is distinct from v.girls_code then 'changed' end)));
  end if;
  return public.signup_settings_get();
exception when check_violation then
  raise exception 'Unknown field, or the two codes are the same.';
end;
$$;
revoke all on function public.signup_settings_save(jsonb) from public, anon;
grant execute on function public.signup_settings_save(jsonb) to authenticated;

-- Which batch does this code open? null = sign-up off, code wrong, or that batch's code switched off.
drop function if exists public._signup_gate(text);
create function public._signup_gate(p_code text) returns text
language sql stable security definer set search_path = ''
as $$
  select case
    when not s.open then null
    when s.boys_open and upper(btrim(coalesce(p_code, ''))) = s.boys_code then 'boys'
    when s.girls_open and upper(btrim(coalesce(p_code, ''))) = s.girls_code then 'girls'
  end
    from public.signup_settings s where s.id = 1
$$;
revoke all on function public._signup_gate(text) from public, anon, authenticated;

create or replace function public.signup_check(p_ip text, p_code text, p_username text, p_name text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_ip text := left(coalesce(p_ip, ''), 64); v text := nullif(lower(btrim(coalesce(p_username, ''))), ''); v_ok boolean;
begin
  if public._signup_limited(v_ip, 'check') then return jsonb_build_object('error', 'rate_limited'); end if;
  if public._signup_gate(p_code) is null then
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

-- Same as item 22, except the batch: it comes from the code (p_batch is ignored, kept for the Edge Function).
create or replace function public.signup_create(
  p_ip text, p_code text, p_full_name text, p_username text, p_password text, p_email text, p_track text, p_batch text
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  s       public.signup_settings;
  v_ip    text := left(coalesce(p_ip, ''), 64);
  v_name  text := btrim(regexp_replace(coalesce(p_full_name, ''), '\s+', ' ', 'g'));
  v_user  text := lower(btrim(coalesce(p_username, '')));
  v_batch text;
  v_id    uuid;
  v_msg   text;
  v_staff uuid;
begin
  if public._signup_limited(v_ip, 'create') then return jsonb_build_object('error', 'rate_limited'); end if;
  select * into s from public.signup_settings where id = 1;
  v_batch := public._signup_gate(p_code);
  if v_batch is null then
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
    if exists (select 1 from public.profiles where lower(username) = v_user) then raise exception 'This username is taken. Try another one.'; end if;
    if nullif(btrim(coalesce(p_email, '')), '') is not null
       and exists (select 1 from auth.users where lower(email) = lower(btrim(p_email))) then
      raise exception 'This email cannot be used. Leave it empty or use another one.';
    end if;
    v_id := public._create_auth_user(p_email, p_password, v_name, 'student', p_track, v_batch, v_user);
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
          jsonb_build_object('username', v_user, 'track', p_track, 'batch', v_batch, 'approval', s.approval));

  -- Only trainers who can add students in this batch, and the super admin.
  for v_staff in select w.u from public._staff_with('students.create') as w(u) loop
    if public._scope_ok(v_staff, v_id) then
      perform public._notify(v_staff, 'signup',
        case when s.approval then 'New sign-up to approve: ' else 'New student joined: ' end || v_name,
        v_user || ' · ' || initcap(v_batch) || case when s.approval then ' · tap to approve or reject' else '' end,
        '/admin/users?tab=signups', 'signup:' || v_id);
    end if;
  end loop;

  return jsonb_build_object('id', v_id, 'pending', s.approval, 'batch', v_batch,
                            'email', (select email from auth.users where id = v_id));
end;
$$;
revoke all on function public.signup_check(text, text, text, text) from public, anon, authenticated;
revoke all on function public.signup_create(text, text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.signup_check(text, text, text, text) to service_role;
grant execute on function public.signup_create(text, text, text, text, text, text, text, text) to service_role;

notify pgrst, 'reload schema';
