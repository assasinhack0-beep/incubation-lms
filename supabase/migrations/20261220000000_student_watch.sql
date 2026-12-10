-- =====================================================================
-- Incubation LMS — AI student watch.
-- Every evening each trainer gets ONE summary of their students who are slipping, with the reasons:
--   no activity for N days, absent several class days in a row, often late, work sent back repeatedly,
--   outreach dropping. The reasons are computed here (exact numbers, batch scope applies); Groq only
--   writes the short summary and a suggested next step per student. Groq never sees names or emails:
--   students are sent as S1, S2, … with their numbers only.
-- "When it matters": a student who reaches the absent streak (or twice the idle days) triggers an
-- immediate push to their trainers, at most once a week per student and reason.
-- Without AI (switched off, no key, Groq down) the same report is sent with a plain summary.
-- Shown on the trainer dashboard ("Student watch") and as a push (type "watch", can be switched off).
-- Paste this whole file into Supabase → SQL Editor → Run. Safe to re-run. Needs the earlier migrations.
-- =====================================================================

-- ---------------------------------------------------------------- settings
alter table public.app_settings add column if not exists watch_enabled boolean not null default true;
alter table public.app_settings add column if not exists watch_time time not null default '21:30';
alter table public.app_settings add column if not exists watch_idle_days int not null default 3;
alter table public.app_settings add column if not exists watch_absent_days int not null default 2;
alter table public.app_settings add column if not exists watch_lates int not null default 3;
alter table public.app_settings add column if not exists watch_rejections int not null default 3;
alter table public.app_settings drop constraint if exists app_settings_watch_check;
alter table public.app_settings add constraint app_settings_watch_check
  check (watch_idle_days between 1 and 30 and watch_absent_days between 1 and 14
         and watch_lates between 1 and 14 and watch_rejections between 1 and 20);
grant update (watch_enabled, watch_time, watch_idle_days, watch_absent_days, watch_lates, watch_rejections)
  on public.app_settings to authenticated;

-- Push type "watch" for trainers (can be switched off in Settings like the others).
alter table public.profiles drop constraint if exists profiles_notify_off_check;
alter table public.profiles add constraint profiles_notify_off_check
  check (notify_off <@ '{attendance,streak,review,level,announcement,submissions,summary,leave,watch}'::text[]);

-- ---------------------------------------------------------------- history of sent-back work
-- task_progress only keeps the latest status, so "sent back 3 times in two weeks" needs its own log.
create table if not exists public.review_events (
  id          bigint generated always as identity primary key,
  student_id  uuid not null references public.profiles (id) on delete cascade,
  task_id     text not null,
  at          timestamptz not null default now()
);
create index if not exists review_events_student_idx on public.review_events (student_id, at desc);
alter table public.review_events enable row level security;
revoke all on public.review_events from anon, authenticated;

create or replace function public.task_progress_review_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'changes_requested' and old.status is distinct from 'changes_requested' then
    insert into public.review_events (student_id, task_id) values (new.student_id, new.task_id);
  end if;
  return null;
end;
$$;
drop trigger if exists task_progress_review_event on public.task_progress;
create trigger task_progress_review_event after update of status on public.task_progress
  for each row execute function public.task_progress_review_event();

-- ---------------------------------------------------------------- reports
create table if not exists public.watch_reports (
  id           bigint generated always as identity primary key,
  staff_id     uuid not null references public.profiles (id) on delete cascade,
  day          date not null,
  items        jsonb not null default '[]'::jsonb,   -- [{id, name, batch, score, reasons:[{code,n,text}]}]
  summary      text,
  notes        jsonb not null default '{}'::jsonb,   -- {student_id: "suggested next step"}
  status       text not null default 'queued' check (status in ('queued', 'running', 'done', 'plain')),
  notify       boolean not null default true,
  attempts     int not null default 0,
  next_try_at  timestamptz not null default now(),
  model        text,
  error        text,
  created_at   timestamptz not null default now(),
  finished_at  timestamptz,
  unique (staff_id, day)
);
create index if not exists watch_reports_queue_idx on public.watch_reports (next_try_at) where status in ('queued', 'running');
alter table public.watch_reports enable row level security;
revoke all on public.watch_reports from anon, authenticated;   -- read through my_watch() only

create table if not exists public.watch_alerts (
  student_id  uuid not null references public.profiles (id) on delete cascade,
  code        text not null,
  at          timestamptz not null default now(),
  primary key (student_id, code)
);
alter table public.watch_alerts enable row level security;
revoke all on public.watch_alerts from anon, authenticated;

-- ---------------------------------------------------------------- signals (all active students at once)
create or replace function public._watch_all()
returns table (student_id uuid, name text, batch text, score int, reasons jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  with cfg as (select watch_idle_days, watch_absent_days, watch_lates, watch_rejections from public.app_settings where id = 1),
  t as (select public.pk_today() as today),
  base as (
    select p.id, p.full_name, p.batch, p.created_at,
           greatest(
             (select max(tp.updated_at) from public.task_progress tp where tp.student_id = p.id and tp.source is null),
             (select max(o.updated_at) from public.outreach_logs o where o.student_id = p.id)) as last_act,
           (select count(*) from public.attendance a, t
             where a.student_id = p.id and a.status = 'late' and a.day > t.today - 14)::int as lates,
           (select count(*) from public.review_events r
             where r.student_id = p.id and r.at > now() - interval '14 days')::int as rejections,
           (select coalesce(sum(o.linkedin_requests + o.linkedin_dms + o.social_dms + o.emails + o.followups + o.proposals), 0)
              from public.outreach_logs o, t where o.student_id = p.id and o.day > t.today - 7)::int as out_now,
           (select coalesce(sum(o.linkedin_requests + o.linkedin_dms + o.social_dms + o.emails + o.followups + o.proposals), 0)
              from public.outreach_logs o, t where o.student_id = p.id and o.day > t.today - 14 and o.day <= t.today - 7)::int as out_prev,
           (select count(*) from (
               select a.status, sum(case when a.status <> 'absent' then 1 else 0 end) over (order by a.day desc) as brk
                 from public.attendance a, t
                where a.student_id = p.id and a.day <= t.today and a.day > t.today - 30) q
             where q.brk = 0)::int as absent_run
      from public.profiles p
     where p.role = 'student' and p.is_active
  ),
  sig as (
    select b.*, floor(extract(epoch from now() - coalesce(b.last_act, b.created_at)) / 86400)::int as idle, c.*
      from base b cross join cfg c
  ),
  r as (
    select s.id, s.full_name, s.batch,
      array_remove(array[
        case when s.idle >= s.watch_idle_days and s.created_at < now() - make_interval(days => s.watch_idle_days)
             then jsonb_build_object('code', 'idle', 'n', s.idle,
                  'text', case when s.last_act is null then 'No activity since joining (' || s.idle || ' days)'
                               else 'No activity for ' || s.idle || ' days' end) end,
        case when s.absent_run >= s.watch_absent_days
             then jsonb_build_object('code', 'absent', 'n', s.absent_run, 'text', 'Absent ' || s.absent_run || ' class days in a row') end,
        case when s.lates >= s.watch_lates
             then jsonb_build_object('code', 'late', 'n', s.lates, 'text', 'Late ' || s.lates || ' times in 14 days') end,
        case when s.rejections >= s.watch_rejections
             then jsonb_build_object('code', 'rejected', 'n', s.rejections, 'text', s.rejections || ' tasks sent back in 14 days') end,
        case when s.out_prev >= 20 and s.out_now < s.out_prev / 2
             then jsonb_build_object('code', 'outreach', 'n', round(100 - 100.0 * s.out_now / s.out_prev)::int,
                  'text', 'Outreach down ' || round(100 - 100.0 * s.out_now / s.out_prev)::int || '% (' || s.out_now || ' vs ' || s.out_prev || ' the week before)') end
      ], null) as rs,
      least(s.idle, 30) * (s.idle >= s.watch_idle_days)::int + 3 * s.absent_run * (s.absent_run >= s.watch_absent_days)::int
        + s.lates * (s.lates >= s.watch_lates)::int + 2 * s.rejections * (s.rejections >= s.watch_rejections)::int
        + 4 * (s.out_prev >= 20 and s.out_now < s.out_prev / 2)::int as score
      from sig s
  )
  select r.id, r.full_name, r.batch, r.score, to_jsonb(r.rs) from r where cardinality(r.rs) > 0
$$;

create or replace function public._watch_plain(p_items jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when jsonb_array_length(p_items) = 0 then 'Nobody is slipping right now. 🎉' else
    jsonb_array_length(p_items) || case when jsonb_array_length(p_items) = 1 then ' student needs' else ' students need' end || ' attention: ' ||
    (select string_agg(n || ' ' || label, ', ' order by n desc)
       from (select count(*) as n,
                    case x->>'code' when 'idle' then 'inactive' when 'absent' then 'absent in a row' when 'late' then 'often late'
                                    when 'rejected' then 'work sent back often' else 'outreach dropping' end as label
               from jsonb_array_elements(p_items) i, jsonb_array_elements(i->'reasons') x group by 2) c) || '.'
  end
$$;

-- Build (or rebuild) today's report for one trainer. p_all: output of _watch_all as jsonb, computed once.
create or replace function public._watch_build(p_staff uuid, p_all jsonb, p_notify boolean)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_items jsonb;
  v_ai    boolean := (select ai_enabled from public.app_settings where id = 1);
  v_id    bigint;
  v_n     int;
begin
  select coalesce(jsonb_agg(x order by (x->>'score')::int desc), '[]'::jsonb) into v_items
    from (select x from jsonb_array_elements(p_all) x
           where public._scope_ok(p_staff, (x->>'id')::uuid)
           order by (x->>'score')::int desc limit 25) q;
  v_n := jsonb_array_length(v_items);
  insert into public.watch_reports as w (staff_id, day, items, summary, notes, status, notify, attempts, next_try_at, model, error, finished_at)
  values (p_staff, public.pk_today(), v_items, public._watch_plain(v_items), '{}',
          case when v_ai and v_n > 0 then 'queued' else 'plain' end, p_notify, 0, now(), null, null,
          case when v_ai and v_n > 0 then null else now() end)
  on conflict (staff_id, day) do update
     set items = excluded.items, summary = excluded.summary, notes = '{}', status = excluded.status,
         notify = excluded.notify, attempts = 0, next_try_at = now(), model = null, error = null,
         finished_at = excluded.finished_at, created_at = now()
  returning id into v_id;
  if not (v_ai and v_n > 0) and p_notify and v_n > 0 then perform public._watch_push(v_id); end if;
  return v_id;
end;
$$;

create or replace function public._watch_push(p_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare w public.watch_reports;
begin
  select * into w from public.watch_reports where id = p_id;
  if w.id is null or not w.notify or jsonb_array_length(w.items) = 0 then return; end if;
  perform public._notify(w.staff_id, 'watch',
    '👀 ' || jsonb_array_length(w.items) || case when jsonb_array_length(w.items) = 1 then ' student needs' else ' students need' end || ' attention',
    coalesce(w.summary, '') || ' ' || (select 'Top: ' || string_agg(split_part(x->>'name', ' ', 1), ', ')
                                         from (select x from jsonb_array_elements(w.items) x limit 3) q),
    '/admin#watch', 'watch');
end;
$$;

create or replace function public._watch_staff()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select x from public._staff_with('review') x union select x from public._staff_with('attendance') x
$$;

-- ---------------------------------------------------------------- every 5 minutes
create or replace function public.watch_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s      public.app_settings;
  v_now  timestamp := public.pk_now();
  v_all  jsonb;
  r      record;
begin
  select * into s from public.app_settings where id = 1;
  if not coalesce(s.watch_enabled, false) then return; end if;

  -- The daily report.
  if public._due(s.watch_time) and public._claim_slot('watch', v_now::date::text) then
    select coalesce(jsonb_agg(jsonb_build_object('id', student_id, 'name', name, 'batch', batch, 'score', score, 'reasons', reasons)), '[]')
      into v_all from public._watch_all();
    for r in select x as id from public._watch_staff() x loop
      perform public._watch_build(r.id, v_all, true);
    end loop;
  end if;

  -- When it matters: a fresh absent streak or a long silence → push now (once a week per student and reason).
  if v_now::time between time '08:00' and time '22:00'
     and public._claim_slot('watch-urgent', to_char(v_now, 'YYYY-MM-DD HH24')) then
    for r in
      select w.student_id, w.name, x->>'code' as code, x->>'text' as txt
        from public._watch_all() w, jsonb_array_elements(w.reasons) x
       where (x->>'code' = 'absent' and (x->>'n')::int >= s.watch_absent_days)
          or (x->>'code' = 'idle' and (x->>'n')::int >= 2 * s.watch_idle_days)
    loop
      insert into public.watch_alerts as a (student_id, code, at) values (r.student_id, r.code, now())
      on conflict (student_id, code) do update set at = now() where a.at < now() - interval '7 days';
      if found then
        perform public._notify(st, 'watch', '⚠️ ' || r.name || ': ' || lower(left(r.txt, 1)) || substr(r.txt, 2),
                               'Check in with them today.', '/admin/students/' || r.student_id, 'watch:' || r.student_id)
           from public._watch_staff() st where public._scope_ok(st, r.student_id);
      end if;
    end loop;
  end if;

  if exists (select 1 from public.watch_reports where status in ('queued', 'running') and next_try_at <= now()) then
    perform public._kick_ai();
  end if;
  delete from public.watch_reports where day < public.pk_today() - 60;
  delete from public.review_events where at < now() - interval '120 days';
end;
$$;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'incubation-lms-watch') then perform cron.unschedule('incubation-lms-watch'); end if;
  perform cron.schedule('incubation-lms-watch', '*/5 * * * *', 'select public.watch_tick()');
end $$;

-- ---------------------------------------------------------------- Edge Function side (service key only)
-- Reports to summarise. Students are anonymised: S1, S2, … in the order of items.
create or replace function public.watch_claim(p_limit int default 2)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s     public.app_settings;
  v_ids bigint[];
  r     record;
begin
  select * into s from public.app_settings where id = 1;
  update public.watch_reports set status = 'queued' where status = 'running' and next_try_at < now() - interval '10 minutes';
  if not s.ai_enabled then   -- AI switched off meanwhile: send the plain version
    for r in update public.watch_reports set status = 'plain', finished_at = now() where status = 'queued' returning id loop
      perform public._watch_push(r.id);
    end loop;
    return jsonb_build_object('model', s.ai_model, 'reports', '[]'::jsonb);
  end if;
  with picked as (
    select id from public.watch_reports where status = 'queued' and next_try_at <= now()
     order by next_try_at, id limit greatest(1, least(p_limit, 5)) for update skip locked
  ), upd as (
    update public.watch_reports w set status = 'running', attempts = attempts + 1, next_try_at = now()
      from picked where w.id = picked.id returning w.id
  )
  select array_agg(id) into v_ids from upd;
  return jsonb_build_object('model', s.ai_model, 'reports', coalesce((
    select jsonb_agg(jsonb_build_object('id', w.id, 'students', (
      select jsonb_agg(jsonb_build_object('ref', 'S' || o.n, 'batch', o.x->>'batch',
                                          'signals', (select jsonb_agg(jsonb_build_object('code', y->>'code', 'value', (y->>'n')::int, 'detail', y->>'text'))
                                                        from jsonb_array_elements(o.x->'reasons') y)) order by o.n)
        from jsonb_array_elements(w.items) with ordinality o(x, n))))
      from public.watch_reports w where w.id = any (coalesce(v_ids, '{}'))), '[]'::jsonb));
end;
$$;

-- p_result: { ok: true, summary, notes: {S1: "..."}, model } | { ok: false, error, retry_after_s, rate_limited }
create or replace function public.watch_finish(p_id bigint, p_result jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  w       public.watch_reports;
  v_notes jsonb;
  v_sum   text;
  v_name  text;
  v_i     int;
begin
  select * into w from public.watch_reports where id = p_id for update;
  if w.id is null or w.status <> 'running' then return; end if;
  if not coalesce((p_result->>'ok')::boolean, false) then
    if coalesce((p_result->>'rate_limited')::boolean, false) and w.attempts < 6 then
      update public.watch_reports set status = 'queued', error = left(p_result->>'error', 300),
             next_try_at = now() + make_interval(secs => least(greatest(coalesce((p_result->>'retry_after_s')::int, 60), 5), 1800))
       where id = p_id;
    elsif w.attempts < 3 then
      update public.watch_reports set status = 'queued', error = left(p_result->>'error', 300),
             next_try_at = now() + make_interval(secs => 60 * power(4, w.attempts)::int)
       where id = p_id;
    else   -- give up on the AI, send the plain report
      update public.watch_reports set status = 'plain', error = left(p_result->>'error', 300), finished_at = now() where id = p_id;
      perform public._watch_push(p_id);
    end if;
    return;
  end if;
  -- S<n> → student id, only for students in this report; text is capped.
  select coalesce(jsonb_object_agg(o.x->>'id', left(p_result->'notes'->>('S' || o.n), 240)) filter (where p_result->'notes'->>('S' || o.n) is not null), '{}')
    into v_notes from jsonb_array_elements(w.items) with ordinality o(x, n);
  -- The AI writes S1, S2, …; the trainer reads first names (replaced here, so names never left the database).
  v_sum := left(coalesce(nullif(trim(p_result->>'summary'), ''), w.summary), 600);
  for v_i in reverse jsonb_array_length(w.items) .. 1 loop
    v_name := split_part(w.items->(v_i - 1)->>'name', ' ', 1);
    v_sum := regexp_replace(v_sum, '\mS' || v_i || '\M', v_name, 'g');
    select coalesce(jsonb_object_agg(k, regexp_replace(v, '\mS' || v_i || '\M', v_name, 'g')), '{}') into v_notes from jsonb_each_text(v_notes) e(k, v);
  end loop;
  update public.watch_reports
     set status = 'done', summary = v_sum, notes = v_notes,
         model = left(p_result->>'model', 80), error = null, finished_at = now()
   where id = p_id;
  perform public._watch_push(p_id);
end;
$$;

-- ---------------------------------------------------------------- trainer side
-- My latest report (today or the last 3 days), only students still in my scope.
create or replace function public.my_watch()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  w   public.watch_reports;
  me  uuid := (select auth.uid());
begin
  if not public.is_admin() then raise exception 'Only trainers can see the student watch.'; end if;
  select * into w from public.watch_reports where staff_id = me and day > public.pk_today() - 3 order by day desc limit 1;
  if w.id is null then return null; end if;
  return jsonb_build_object(
    'day', w.day, 'status', w.status, 'summary', w.summary, 'model', w.model, 'at', coalesce(w.finished_at, w.created_at),
    'ai', w.status = 'done',
    'items', coalesce((select jsonb_agg(x || jsonb_build_object('note', w.notes->>(x->>'id')) order by (x->>'score')::int desc)
                         from jsonb_array_elements(w.items) x where public._scope_ok(me, (x->>'id')::uuid)), '[]'::jsonb));
end;
$$;

-- "Refresh now": rebuild my report for today (no push; the AI summary follows within a minute).
create or replace function public.watch_refresh()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_all jsonb;
begin
  if not public.is_admin() then raise exception 'Only trainers can refresh the student watch.'; end if;
  if not public._aal_ok() then raise exception 'Verify your sign-in code first.'; end if;
  perform public._rate_limit('watch', 6, interval '1 hour');
  select coalesce(jsonb_agg(jsonb_build_object('id', student_id, 'name', name, 'batch', batch, 'score', score, 'reasons', reasons)), '[]')
    into v_all from public._watch_all()
   where public._scope_ok((select auth.uid()), student_id);
  perform public._watch_build((select auth.uid()), v_all, false);
  perform public._kick_ai();
end;
$$;

revoke all on function public._watch_all() from public, anon, authenticated;
revoke all on function public._watch_build(uuid, jsonb, boolean) from public, anon, authenticated;
revoke all on function public._watch_push(bigint) from public, anon, authenticated;
revoke all on function public._watch_staff() from public, anon, authenticated;
revoke all on function public.watch_tick() from public, anon, authenticated;
revoke all on function public.watch_claim(int) from public, anon, authenticated;
revoke all on function public.watch_finish(bigint, jsonb) from public, anon, authenticated;
revoke all on function public.task_progress_review_event() from public, anon, authenticated;
revoke all on function public.my_watch() from public, anon;
revoke all on function public.watch_refresh() from public, anon;
grant execute on function public.my_watch() to authenticated;
grant execute on function public.watch_refresh() to authenticated;
grant execute on function public.watch_claim(int) to service_role;
grant execute on function public.watch_finish(bigint, jsonb) to service_role;
