-- =====================================================================
-- Incubation LMS — item 17: certificates of completion.
-- A student who finishes every level of their roadmap (all tasks done or approved; placement counts) gets a
-- certificate. With "issue automatically" on (default), it is issued the moment the last task is done;
-- otherwise a trainer with the new "certificates" permission (batch scope) or the super admin issues it.
-- Staff can re-issue (e.g. after a name correction: same ID, new name) and revoke with a reason.
-- The certificate itself is drawn in the browser (PDF + PNG). The database keeps a frozen copy of what is
-- printed (name, field, dates, numbers, signatories, organisation) so a download always matches the record.
-- Anyone can check an ID at /verify/<id>: only name, field, dates and Valid / Revoked, rate-limited.
-- Paste into Supabase → SQL Editor → Run. Safe to re-run. Needs the earlier migrations.
-- =====================================================================

-- ---------------------------------------------------------------- permission
alter table public.profiles drop constraint if exists profiles_permissions_check;
alter table public.profiles add constraint profiles_permissions_check check (permissions <@ array[
  'students.create', 'students.edit', 'students.delete', 'passwords.reset', 'review', 'attendance',
  'announcements', 'settings', 'progress.adjust', 'certificates']::text[]);

-- ---------------------------------------------------------------- task catalog gets XP (for "4,300 XP" on the certificate)
alter table public.task_catalog add column if not exists xp int;

create or replace function public.sync_task_catalog(p_hash text, p_rows jsonb)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'Only trainers can do this.'; end if;
  perform public._rate_limit('sync_task_catalog', 20, interval '1 hour');
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 5000 then raise exception 'Bad catalog.'; end if;
  if (select catalog_hash from public.app_settings where id = 1) is not distinct from p_hash then return 0; end if;
  create temp table _cat on commit drop as
    select * from jsonb_to_recordset(p_rows) as x(task_id text, track_id text, level_id text, level_no int, level_slug text,
                                                   level_title text, title text, description text, proof text, hint text, xp int);
  delete from public.task_catalog c where not exists (select 1 from _cat where _cat.task_id = c.task_id);
  insert into public.task_catalog (task_id, track_id, level_id, level_no, level_slug, level_title, title, description, proof, hint, xp)
  select task_id, track_id, level_id, level_no, level_slug, left(level_title, 300), left(title, 300), left(description, 4000), proof,
         left(hint, 500), least(greatest(coalesce(xp, 0), 0), 1000)
    from _cat where task_id is not null
  on conflict (task_id) do update
    set track_id = excluded.track_id, level_id = excluded.level_id, level_no = excluded.level_no, level_slug = excluded.level_slug,
        level_title = excluded.level_title, title = excluded.title, description = excluded.description,
        proof = excluded.proof, hint = excluded.hint, xp = excluded.xp;
  get diagnostics n = row_count;
  update public.app_settings set catalog_hash = p_hash where id = 1;
  return n;
end;
$$;

-- ---------------------------------------------------------------- settings (super admin)
create table if not exists public.cert_settings (
  id             int primary key default 1 check (id = 1),
  org_name       text not null default 'Incubation Center' check (char_length(org_name) between 2 and 80),
  org_line       text check (char_length(org_line) <= 120),          -- e.g. "Lahore, Pakistan"
  logo_v         int,                                                 -- cert-assets/logo-<v>.png
  director_name  text check (char_length(director_name) <= 80),
  director_title text not null default 'Director' check (char_length(director_title) <= 80),
  director_sig   int,                                                 -- cert-assets/director-<v>.png
  boys_name      text check (char_length(boys_name) <= 80),
  boys_title     text not null default 'Lead Trainer' check (char_length(boys_title) <= 80),
  boys_sig       int,
  girls_name     text check (char_length(girls_name) <= 80),
  girls_title    text not null default 'Lead Trainer' check (char_length(girls_title) <= 80),
  girls_sig      int,
  auto_issue     boolean not null default true,
  updated_at     timestamptz not null default now(),
  updated_by     uuid references public.profiles (id) on delete set null
);
insert into public.cert_settings (id) values (1) on conflict (id) do nothing;
alter table public.cert_settings enable row level security;
revoke all on public.cert_settings from anon, authenticated;   -- read through cert_settings_get()

-- ---------------------------------------------------------------- certificates
create table if not exists public.certificates (
  id             text primary key check (id ~ '^IC-[A-Z2-9]{5}-[A-Z2-9]{5}$'),
  student_id     uuid references public.profiles (id) on delete set null,   -- kept (and verifiable) if the account is deleted
  full_name      text not null check (char_length(full_name) between 1 and 120),
  track_id       text not null,
  track_title    text not null,
  started_on     date not null,
  completed_on   date not null,
  stats          jsonb not null default '{}'::jsonb,   -- {levels, tasks, xp, projects}
  signers        jsonb not null default '{}'::jsonb,   -- {director:{name,title,sig}, trainer:{name,title,sig}|null}
  org            jsonb not null default '{}'::jsonb,   -- {name, line, logo}
  issued_at      timestamptz not null default now(),
  issued_by      uuid references public.profiles (id) on delete set null,  -- null = issued automatically
  issued_by_name text,
  version        int not null default 1,
  reissued_at    timestamptz,
  revoked_at     timestamptz,
  revoked_by     uuid references public.profiles (id) on delete set null,
  revoke_reason  text check (char_length(revoke_reason) <= 300),
  check (completed_on >= started_on)
);
create unique index if not exists certificates_one_live on public.certificates (student_id, track_id)
  where revoked_at is null and student_id is not null;
create index if not exists certificates_student_idx on public.certificates (student_id);
alter table public.certificates enable row level security;
revoke all on public.certificates from anon, authenticated;
grant select on public.certificates to authenticated;
drop policy if exists "certificates: own or staff in scope" on public.certificates;
create policy "certificates: own or staff in scope" on public.certificates for select to authenticated
  using (student_id = (select auth.uid()) or student_id = any ((select public._my_student_ids())::uuid[]));

-- ---------------------------------------------------------------- storage: logo + signatures (small PNGs, never overwritten)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cert-assets', 'cert-assets', false, 153600, array['image/png'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "cert-assets: signed-in read" on storage.objects;
create policy "cert-assets: signed-in read" on storage.objects
  for select to authenticated using (bucket_id = 'cert-assets');
drop policy if exists "cert-assets: super admin insert" on storage.objects;
create policy "cert-assets: super admin insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'cert-assets' and name ~ '^(logo|director|boys|girls)-[0-9]{1,6}\.png$' and (select public.is_super_admin()));

-- ---------------------------------------------------------------- helpers
create or replace function public._track_title(p_track text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_track
    when 'web' then 'Web Development' when 'marketing' then 'Digital Marketing' when 'design' then 'Graphic Designing'
    when 'ai-engineer' then 'AI Engineer' when 'automation' then 'AI Automation' when 'app' then 'App Development'
    when 'branding' then 'Social Media & Personal Branding' when 'content' then 'Content Creation' else p_track end
$$;

-- Where a student stands on their roadmap, from the synced task list. Complete = every level complete.
create or replace function public._cert_progress(p_student uuid)
returns table (track_id text, total int, done int, levels int, levels_done int, xp int, projects int, last_done timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  with s as (select p.track_id from public.profiles p where p.id = p_student and p.role = 'student' and p.track_id is not null),
  c as (
    select k.level_no, k.xp, k.proof, t.task_id is not null as d, coalesce(t.reviewed_at, t.updated_at) as at
      from s join public.task_catalog k on k.track_id = s.track_id
      left join public.task_progress t on t.student_id = p_student and t.task_id = k.task_id and t.status in ('done', 'approved')
  ),
  l as (select level_no, bool_and(d) as ok from c group by level_no)
  select s.track_id,
         (select count(*) from c)::int, (select count(*) from c where d)::int,
         (select count(*) from l)::int, (select count(*) from l where ok)::int,
         (select coalesce(sum(xp), 0) from c)::int, (select count(*) from c where proof = 'link')::int,
         (select max(at) from c where d)
    from s
$$;

create or replace function public._cert_new_id()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  a text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  b bytea;
  s text := '';
begin
  loop
    b := uuid_send(gen_random_uuid());
    s := '';
    for i in 0..9 loop s := s || substr(a, (get_byte(b, i) % 32) + 1, 1); end loop;
    s := 'IC-' || substr(s, 1, 5) || '-' || substr(s, 6, 5);
    exit when not exists (select 1 from public.certificates where id = s);
  end loop;
  return s;
end;
$$;

-- What is printed for the signatories and organisation right now (frozen into each certificate).
create or replace function public._cert_snapshot(p_batch text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'org', jsonb_build_object('name', c.org_name, 'line', c.org_line, 'logo', c.logo_v),
    'signers', jsonb_build_object(
      'director', jsonb_build_object(
        'name', coalesce(nullif(btrim(c.director_name), ''), (select full_name from public.profiles where role = 'super_admin' and is_active order by created_at limit 1)),
        'title', c.director_title, 'sig', c.director_sig, 'slot', 'director'),
      'trainer', case
        when p_batch = 'girls' and nullif(btrim(c.girls_name), '') is not null
          then jsonb_build_object('name', c.girls_name, 'title', c.girls_title, 'sig', c.girls_sig, 'slot', 'girls')
        when coalesce(p_batch, 'boys') = 'boys' and nullif(btrim(c.boys_name), '') is not null
          then jsonb_build_object('name', c.boys_name, 'title', c.boys_title, 'sig', c.boys_sig, 'slot', 'boys')
        when p_batch is null and nullif(btrim(c.girls_name), '') is not null
          then jsonb_build_object('name', c.girls_name, 'title', c.girls_title, 'sig', c.girls_sig, 'slot', 'girls')
      end))
  from public.cert_settings c where c.id = 1
$$;

-- Issue a certificate if the student has finished. p_by: staff id (null = automatic). Returns the ID, or null
-- when not finished / already has one (p_strict raises instead).
create or replace function public._cert_issue(p_student uuid, p_by uuid, p_started date, p_strict boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  st   public.profiles;
  pr   record;
  snap jsonb;
  v_id text;
  v_started date;
  v_done date;
begin
  select * into st from public.profiles where id = p_student and role = 'student';
  if st.id is null then
    if p_strict then raise exception 'Student not found.'; end if;
    return null;
  end if;
  select * into pr from public._cert_progress(p_student);
  if pr.track_id is null or pr.total = 0 then
    if p_strict then raise exception 'The task list for this field is not synced yet. Open Certificates once as a trainer, then try again.'; end if;
    return null;
  end if;
  if pr.levels_done < pr.levels then
    if p_strict then raise exception '% has finished % of % levels. A certificate needs every level.', st.full_name, pr.levels_done, pr.levels; end if;
    return null;
  end if;
  if exists (select 1 from public.certificates where student_id = p_student and track_id = pr.track_id and revoked_at is null) then
    if p_strict then raise exception '% already has a certificate for this field. Re-issue it instead.', st.full_name; end if;
    return null;
  end if;

  v_done := coalesce((pr.last_done at time zone 'Asia/Karachi')::date, public.pk_today());
  v_started := coalesce(p_started,
    least((st.created_at at time zone 'Asia/Karachi')::date,
          (select min((t.created_at at time zone 'Asia/Karachi')::date) from public.task_progress t where t.student_id = p_student)));
  if v_started > v_done then
    if p_started is not null then raise exception 'The start date must be on or before the completion date (%).', to_char(v_done, 'FMDD Mon YYYY'); end if;
    v_started := v_done;
  end if;

  snap := public._cert_snapshot(st.batch);
  v_id := public._cert_new_id();
  insert into public.certificates (id, student_id, full_name, track_id, track_title, started_on, completed_on, stats, signers, org,
                                   issued_by, issued_by_name)
  values (v_id, p_student, st.full_name, pr.track_id, public._track_title(pr.track_id), v_started, v_done,
          jsonb_build_object('levels', pr.levels, 'tasks', pr.total, 'xp', pr.xp, 'projects', pr.projects),
          snap->'signers', snap->'org',
          p_by, (select full_name from public.profiles where id = p_by));

  insert into public.audit_log (actor_id, actor_name, action, target_id, target_name, details)
  values (p_by, coalesce((select full_name from public.profiles where id = p_by), 'Automatic'), 'certificate.issue', p_student, st.full_name,
          jsonb_build_object('id', v_id, 'track', pr.track_id, 'auto', p_by is null));
  perform public._notify(p_student, 'level', 'Your certificate is ready',
    'You completed ' || public._track_title(pr.track_id) || '. Download it and add it to LinkedIn.', '/app/certificate', 'cert:' || v_id);
  return v_id;
end;
$$;

-- Last task done → issue automatically (if on). Never blocks the tick itself.
create or replace function public.cert_on_progress()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select auto_issue from public.cert_settings where id = 1) then return null; end if;
  if exists (select 1 from public.certificates c join public.profiles p on p.id = new.student_id
              where c.student_id = new.student_id and c.track_id = p.track_id) then
    return null;   -- has one already, or one was revoked (then staff decide)
  end if;
  begin
    perform public._cert_issue(new.student_id, null, null, false);
  exception when others then
    raise warning 'certificate auto-issue failed for %: %', new.student_id, sqlerrm;
  end;
  return null;
end;
$$;
drop trigger if exists cert_on_progress on public.task_progress;
create trigger cert_on_progress after insert or update of status on public.task_progress
  for each row when (new.status in ('done', 'approved')) execute function public.cert_on_progress();

-- ---------------------------------------------------------------- RPCs
-- Student: claim a certificate after finishing (covers students who finished before this feature).
create or replace function public.claim_certificate()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare v text;
begin
  if not exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'student' and is_active) then
    raise exception 'Only students can do this.';
  end if;
  perform public._rate_limit('claim_certificate', 10, interval '10 minutes');
  select id into v from public.certificates c
   where c.student_id = (select auth.uid()) and c.revoked_at is null
     and c.track_id = (select track_id from public.profiles where id = (select auth.uid()));
  if v is not null then return v; end if;
  if not (select auto_issue from public.cert_settings where id = 1) then return null; end if;
  if exists (select 1 from public.certificates where student_id = (select auth.uid()) and revoked_at is not null) then
    return null;   -- a revoked certificate is only replaced by staff
  end if;
  return public._cert_issue((select auth.uid()), null, null, false);
end;
$$;

-- Staff: everyone in scope with their roadmap progress and live certificate.
create or replace function public.cert_list()
returns table (id uuid, full_name text, batch text, track_id text, is_active boolean, avatar_version int,
               total int, done int, levels int, levels_done int, cert_id text, issued_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_perm('certificates') then raise exception 'You don''t have access to certificates.' using errcode = '42501'; end if;
  return query
  with st as (
    select p.id, p.full_name, p.batch, p.track_id, p.is_active, p.avatar_version from public.profiles p
     where p.role = 'student' and p.track_id is not null and p.id = any (public._my_student_ids())
  ),
  pl as (
    select st.id, k.level_no, count(*) as n, count(t.task_id) as d
      from st join public.task_catalog k on k.track_id = st.track_id
      left join public.task_progress t on t.student_id = st.id and t.task_id = k.task_id and t.status in ('done', 'approved')
     group by st.id, k.level_no
  ),
  agg as (select pl.id, sum(n)::int as total, sum(d)::int as done, count(*)::int as levels, count(*) filter (where n = d)::int as levels_done
            from pl group by pl.id)
  select st.id, st.full_name, st.batch, st.track_id, st.is_active, st.avatar_version,
         coalesce(a.total, 0), coalesce(a.done, 0), coalesce(a.levels, 0), coalesce(a.levels_done, 0), c.id, c.issued_at
    from st left join agg a on a.id = st.id
    left join public.certificates c on c.student_id = st.id and c.track_id = st.track_id and c.revoked_at is null
   order by st.full_name;
end;
$$;

create or replace function public.issue_certificate(p_student uuid, p_started date default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_perm('certificates') or not public._staff_can_see(p_student) then
    raise exception 'You can''t issue certificates for this student.' using errcode = '42501';
  end if;
  perform public._rate_limit('certificate_write', 60, interval '1 hour');
  return public._cert_issue(p_student, (select auth.uid()), p_started, true);
end;
$$;

-- Same ID, refreshed name (from the profile), signatories and organisation; optional start-date fix.
create or replace function public.reissue_certificate(p_id text, p_started date default null)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  c    public.certificates;
  st   public.profiles;
  snap jsonb;
begin
  select * into c from public.certificates where id = upper(btrim(p_id));
  if c.id is null then raise exception 'Certificate not found.'; end if;
  if c.student_id is null or not public.has_perm('certificates') or not public._staff_can_see(c.student_id) then
    raise exception 'You can''t change this certificate.' using errcode = '42501';
  end if;
  if c.revoked_at is not null then raise exception 'This certificate was revoked. Issue a new one instead.'; end if;
  if p_started is not null and p_started > c.completed_on then
    raise exception 'The start date must be on or before the completion date (%).', to_char(c.completed_on, 'FMDD Mon YYYY');
  end if;
  perform public._rate_limit('certificate_write', 60, interval '1 hour');
  select * into st from public.profiles where id = c.student_id;
  snap := public._cert_snapshot(st.batch);
  update public.certificates
     set full_name = st.full_name, started_on = coalesce(p_started, started_on), signers = snap->'signers', org = snap->'org',
         version = version + 1, reissued_at = now()
   where id = c.id;
  perform public._audit('certificate.reissue', c.student_id, jsonb_build_object('id', c.id, 'old_name', c.full_name, 'new_name', st.full_name,
                        'old_start', c.started_on, 'new_start', coalesce(p_started, c.started_on)));
  perform public._notify(c.student_id, 'level', 'Your certificate was updated', 'Download the new copy from the Certificate page.',
                         '/app/certificate', 'cert:' || c.id);
  return c.version + 1;
end;
$$;

create or replace function public.revoke_certificate(p_id text, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.certificates;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  select * into c from public.certificates where id = upper(btrim(p_id));
  if c.id is null then raise exception 'Certificate not found.'; end if;
  if c.student_id is null or not public.has_perm('certificates') or not public._staff_can_see(c.student_id) then
    raise exception 'You can''t change this certificate.' using errcode = '42501';
  end if;
  if c.revoked_at is not null then raise exception 'This certificate is already revoked.'; end if;
  if char_length(v_reason) < 3 or char_length(v_reason) > 300 then raise exception 'Write a reason (3 to 300 characters).'; end if;
  perform public._rate_limit('certificate_write', 60, interval '1 hour');
  update public.certificates set revoked_at = now(), revoked_by = (select auth.uid()), revoke_reason = v_reason where id = c.id;
  perform public._audit('certificate.revoke', c.student_id, jsonb_build_object('id', c.id, 'reason', v_reason));
  perform public._notify(c.student_id, 'level', 'Your certificate was withdrawn', v_reason, '/app/certificate', 'cert:' || c.id);
end;
$$;

create or replace function public.cert_settings_get()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_perm('certificates') and not public.is_super_admin() then
    raise exception 'You don''t have access to certificates.' using errcode = '42501';
  end if;
  return (select to_jsonb(c) - 'updated_by' from public.cert_settings c where id = 1);
end;
$$;

create or replace function public.cert_settings_save(p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  t text;
  slot text;
begin
  if not public.is_super_admin() or not public._aal_ok() then
    raise exception 'Only the super admin can change certificate settings.' using errcode = '42501';
  end if;
  perform public._rate_limit('cert_settings', 60, interval '1 hour');
  if char_length(btrim(coalesce(p->>'org_name', ''))) < 2 then raise exception 'Enter the organisation name.'; end if;
  -- A signature or logo version must point at a file that was uploaded.
  foreach slot in array array['logo', 'director', 'boys', 'girls'] loop
    t := case slot when 'logo' then p->>'logo_v' else p->>(slot || '_sig') end;
    if t is not null and not exists (select 1 from storage.objects where bucket_id = 'cert-assets' and name = slot || '-' || t || '.png') then
      raise exception 'Upload the % image again, then save.', case slot when 'logo' then 'logo' else 'signature' end;
    end if;
  end loop;
  update public.cert_settings
     set org_name = btrim(p->>'org_name'), org_line = nullif(btrim(p->>'org_line'), ''),
         logo_v = (p->>'logo_v')::int,
         director_name = nullif(btrim(p->>'director_name'), ''), director_title = coalesce(nullif(btrim(p->>'director_title'), ''), 'Director'),
         director_sig = (p->>'director_sig')::int,
         boys_name = nullif(btrim(p->>'boys_name'), ''), boys_title = coalesce(nullif(btrim(p->>'boys_title'), ''), 'Lead Trainer'),
         boys_sig = (p->>'boys_sig')::int,
         girls_name = nullif(btrim(p->>'girls_name'), ''), girls_title = coalesce(nullif(btrim(p->>'girls_title'), ''), 'Lead Trainer'),
         girls_sig = (p->>'girls_sig')::int,
         auto_issue = coalesce((p->>'auto_issue')::boolean, true),
         updated_at = now(), updated_by = (select auth.uid())
   where id = 1;
  perform public._audit('certificate.settings', null, p - 'logo_v' - 'director_sig' - 'boys_sig' - 'girls_sig');
end;
$$;

-- ---------------------------------------------------------------- public check (signed out too)
-- Rate limits for callers without an account: per network address (hashed, kept a day) and overall.
create or replace function public._rate_limit_ip(p_action text, p_max int, p_total int, p_window interval)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ip    text := btrim(split_part(coalesce(nullif(current_setting('request.headers', true), '')::json->>'x-forwarded-for', ''), ',', 1));
  v_secs  double precision := extract(epoch from p_window);
  v_start timestamptz := to_timestamp(floor(extract(epoch from now()) / v_secs) * v_secs);
  v_hits  int;
begin
  insert into public.rate_limits as r (user_id, action, window_start, hits)
  values ('00000000-0000-0000-0000-000000000000', p_action, v_start, 1)
  on conflict (user_id, action, window_start) do update set hits = r.hits + 1 returning hits into v_hits;
  if v_hits > p_total then raise exception 'Too many checks right now. Please try again in a minute.' using errcode = 'P0429'; end if;
  if v_ip <> '' then
    insert into public.rate_limits as r (user_id, action, window_start, hits)
    values (md5('ip:' || v_ip)::uuid, p_action, v_start, 1)
    on conflict (user_id, action, window_start) do update set hits = r.hits + 1 returning hits into v_hits;
    if v_hits > p_max then raise exception 'Too many checks from this network. Please try again in a minute.' using errcode = 'P0429'; end if;
  end if;
  if random() < 0.02 then delete from public.rate_limits where window_start < now() - interval '1 day'; end if;
end;
$$;

create or replace function public.verify_certificate(p_id text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v text := upper(btrim(coalesce(p_id, '')));
  c public.certificates;
begin
  perform public._rate_limit_ip('verify_certificate', 30, 600, interval '1 minute');
  if v !~ '^IC-[A-Z2-9]{5}-[A-Z2-9]{5}$' then return jsonb_build_object('status', 'not_found'); end if;
  select * into c from public.certificates where id = v;
  if c.id is null then return jsonb_build_object('status', 'not_found'); end if;
  return jsonb_build_object(
    'status', case when c.revoked_at is null then 'valid' else 'revoked' end,
    'id', c.id, 'name', c.full_name, 'track', c.track_title, 'org', c.org->>'name',
    'started_on', c.started_on, 'completed_on', c.completed_on, 'issued_on', (c.issued_at at time zone 'Asia/Karachi')::date,
    'revoked_on', (c.revoked_at at time zone 'Asia/Karachi')::date);
end;
$$;

-- ---------------------------------------------------------------- grants
revoke all on function public._track_title(text) from public, anon, authenticated;
revoke all on function public._cert_progress(uuid) from public, anon, authenticated;
revoke all on function public._cert_new_id() from public, anon, authenticated;
revoke all on function public._cert_snapshot(text) from public, anon, authenticated;
revoke all on function public._cert_issue(uuid, uuid, date, boolean) from public, anon, authenticated;
revoke all on function public.cert_on_progress() from public, anon, authenticated;
revoke all on function public._rate_limit_ip(text, int, int, interval) from public, anon, authenticated;
revoke all on function public.claim_certificate() from public, anon;
revoke all on function public.cert_list() from public, anon;
revoke all on function public.issue_certificate(uuid, date) from public, anon;
revoke all on function public.reissue_certificate(text, date) from public, anon;
revoke all on function public.revoke_certificate(text, text) from public, anon;
revoke all on function public.cert_settings_get() from public, anon;
revoke all on function public.cert_settings_save(jsonb) from public, anon;
revoke all on function public.verify_certificate(text) from public;
grant execute on function public.claim_certificate() to authenticated;
grant execute on function public.cert_list() to authenticated;
grant execute on function public.issue_certificate(uuid, date) to authenticated;
grant execute on function public.reissue_certificate(text, date) to authenticated;
grant execute on function public.revoke_certificate(text, text) to authenticated;
grant execute on function public.cert_settings_get() to authenticated;
grant execute on function public.cert_settings_save(jsonb) to authenticated;
grant execute on function public.verify_certificate(text) to anon, authenticated;
