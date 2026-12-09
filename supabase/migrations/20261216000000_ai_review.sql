-- =====================================================================
-- Incubation LMS — AI review with Groq.
-- When a student submits a link or written answer, a job is queued here. The Edge Function "ai-review"
-- claims jobs, asks Groq (key in the GROQ_API_KEY secret) and reports back:
--   auto   → the AI approves or requests changes at once (only when confident; otherwise it falls back to assist)
--   assist → the AI writes feedback + a suggested decision; a trainer confirms it in one click
--   manual → no AI
-- Defaults: written answers = auto, links = assist. Trainers can always override. Every AI decision is in the
-- audit log with its reasoning. Groq rate limits: jobs wait in the queue and are retried later.
-- Paste this whole file into Supabase → SQL Editor → Run. Safe to re-run. Needs the seven earlier migrations.
-- =====================================================================

-- ---------------------------------------------------------------- settings
alter table public.app_settings add column if not exists ai_enabled boolean not null default false;
alter table public.app_settings add column if not exists ai_model text not null default 'openai/gpt-oss-120b';
alter table public.app_settings add column if not exists ai_threshold real not null default 0.8;
alter table public.app_settings add column if not exists catalog_hash text;
alter table public.app_settings drop constraint if exists app_settings_ai_check;
alter table public.app_settings add constraint app_settings_ai_check
  check (ai_threshold between 0.5 and 0.99 and char_length(ai_model) between 3 and 80);
grant update (ai_enabled, ai_model, ai_threshold) on public.app_settings to authenticated;

-- URL of another Edge Function in the same project, derived from push_url (one place to change).
create or replace function public._fn_url(p_name text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select regexp_replace(push_url, '/functions/v1/.*$', '/functions/v1/' || p_name) from public.app_settings where id = 1
$$;

-- ---------------------------------------------------------------- task catalog (copy of the roadmap texts)
-- The roadmap lives in the app; trainers' browsers copy the task texts here when they change, so the
-- AI can read the task a student answered. Students cannot write it.
create table if not exists public.task_catalog (
  task_id      text primary key,
  track_id     text not null,
  level_id     text not null,
  level_no     int not null,
  level_slug   text not null,
  level_title  text not null,
  title        text not null check (char_length(title) <= 300),
  description  text not null check (char_length(description) <= 4000),
  proof        text not null check (proof in ('check', 'link', 'text')),
  hint         text check (char_length(hint) <= 500)
);
create index if not exists task_catalog_level_idx on public.task_catalog (track_id, level_no);
alter table public.task_catalog enable row level security;
revoke all on public.task_catalog from anon, authenticated;
grant select on public.task_catalog to authenticated;
drop policy if exists "catalog: staff read" on public.task_catalog;
create policy "catalog: staff read" on public.task_catalog for select to authenticated using ((select public.is_admin()));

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
                                                   level_title text, title text, description text, proof text, hint text);
  delete from public.task_catalog c where not exists (select 1 from _cat where _cat.task_id = c.task_id);
  insert into public.task_catalog
  select task_id, track_id, level_id, level_no, level_slug, left(level_title, 300), left(title, 300), left(description, 4000), proof, left(hint, 500)
    from _cat where task_id is not null
  on conflict (task_id) do update
    set track_id = excluded.track_id, level_id = excluded.level_id, level_no = excluded.level_no, level_slug = excluded.level_slug,
        level_title = excluded.level_title, title = excluded.title, description = excluded.description,
        proof = excluded.proof, hint = excluded.hint;
  get diagnostics n = row_count;
  update public.app_settings set catalog_hash = p_hash where id = 1;
  return n;
end;
$$;

-- ---------------------------------------------------------------- per-task mode
create table if not exists public.ai_task_modes (
  task_id     text primary key,
  mode        text not null check (mode in ('auto', 'assist', 'manual')),
  updated_by  uuid references public.profiles (id) on delete set null,
  updated_at  timestamptz not null default now()
);
create index if not exists ai_task_modes_by_idx on public.ai_task_modes (updated_by);
alter table public.ai_task_modes enable row level security;
revoke all on public.ai_task_modes from anon, authenticated;
grant select on public.ai_task_modes to authenticated;
drop policy if exists "ai modes: staff read" on public.ai_task_modes;
create policy "ai modes: staff read" on public.ai_task_modes for select to authenticated using ((select public.is_admin()));

create or replace function public._ai_mode(p_task_id text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select mode from public.ai_task_modes where task_id = p_task_id),
                  (select case proof when 'text' then 'auto' when 'link' then 'assist' else 'manual' end
                     from public.task_catalog where task_id = p_task_id),
                  'manual')
$$;

-- p_mode null = back to the default for its proof type.
create or replace function public.set_ai_mode(p_task_id text, p_mode text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_perm('settings') then raise exception 'You do not have permission to change AI settings.'; end if;
  perform public._rate_limit('set_ai_mode', 300, interval '1 hour');
  if p_mode is null then
    delete from public.ai_task_modes where task_id = p_task_id;
  else
    if p_mode not in ('auto', 'assist', 'manual') then raise exception 'Unknown mode.'; end if;
    insert into public.ai_task_modes (task_id, mode, updated_by) values (p_task_id, p_mode, (select auth.uid()))
    on conflict (task_id) do update set mode = excluded.mode, updated_by = excluded.updated_by, updated_at = now();
  end if;
  perform public._audit('ai.mode', null, jsonb_build_object('task', p_task_id, 'mode', coalesce(p_mode, 'default')));
end;
$$;

-- ---------------------------------------------------------------- jobs + results
create table if not exists public.ai_reviews (
  id           bigint generated always as identity primary key,
  student_id   uuid not null references public.profiles (id) on delete cascade,
  task_id      text not null,
  proof        text not null,
  mode         text not null check (mode in ('auto', 'assist')),
  status       text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed', 'skipped')),
  attempts     int not null default 0,
  next_try_at  timestamptz not null default now(),
  decision     text check (decision in ('approve', 'changes')),
  confidence   real,
  feedback     text,
  reasoning    text,
  flags        text[] not null default '{}',
  model        text,
  applied      text check (applied in ('auto', 'trainer', 'overridden')),
  error        text,
  created_at   timestamptz not null default now(),
  finished_at  timestamptz
);
create index if not exists ai_reviews_student_idx on public.ai_reviews (student_id, task_id, created_at desc);
create index if not exists ai_reviews_queue_idx on public.ai_reviews (next_try_at) where status in ('queued', 'running');
alter table public.ai_reviews enable row level security;
revoke all on public.ai_reviews from anon, authenticated;
grant select on public.ai_reviews to authenticated;
drop policy if exists "ai reviews: staff in scope read" on public.ai_reviews;
create policy "ai reviews: staff in scope read" on public.ai_reviews
  for select to authenticated using (student_id = any ((select public._my_student_ids())::uuid[]));

-- Poke the Edge Function (like push).
create or replace function public._kick_ai()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_url text := public._fn_url('ai-review');
begin
  if v_url is null then return; end if;
  perform net.http_post(url := v_url, body := '{}'::jsonb, headers := '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 60000);
exception when others then
  raise warning 'ai kick failed: %', sqlerrm;
end;
$$;

-- Queue a job (used by the submit trigger and by trainers' "Ask AI").
create or replace function public._ai_enqueue(p_student uuid, p_task_id text, p_proof text, p_mode text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare v_id bigint;
begin
  update public.ai_reviews set status = 'skipped', finished_at = now(), error = 'Replaced by a newer submission'
   where student_id = p_student and task_id = p_task_id and status in ('queued', 'running');
  -- At most 15 AI reviews per student per hour (protects the Groq budget from spam resubmits).
  if (select count(*) from public.ai_reviews where student_id = p_student and created_at > now() - interval '1 hour') >= 15 then
    return null;
  end if;
  insert into public.ai_reviews (student_id, task_id, proof, mode) values (p_student, p_task_id, p_proof, p_mode)
  returning id into v_id;
  return v_id;
end;
$$;

-- On submit: queue for AI when it is on and the task is a link / written answer not set to manual.
-- When a trainer decides: remember whether they followed or overrode the AI suggestion.
create or replace function public.ai_on_progress()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mode text;
  r      public.ai_reviews;
begin
  if new.status = 'submitted' and (tg_op = 'INSERT' or old.status is distinct from 'submitted' or old.proof is distinct from new.proof) then
    if (select ai_enabled from public.app_settings where id = 1) then
      v_mode := public._ai_mode(new.task_id);
      if v_mode in ('auto', 'assist') and exists (select 1 from public.task_catalog where task_id = new.task_id and proof in ('link', 'text')) then
        if public._ai_enqueue(new.student_id, new.task_id, new.proof, v_mode) is not null then perform public._kick_ai(); end if;
      end if;
    end if;
  elsif tg_op = 'UPDATE' and new.status in ('approved', 'changes_requested') and new.reviewed_by is not null
        and old.status is distinct from new.status then
    select * into r from public.ai_reviews
     where student_id = new.student_id and task_id = new.task_id and status = 'done' and applied is null
     order by created_at desc limit 1;
    if r.id is not null then
      update public.ai_reviews
         set applied = case when (r.decision = 'approve') = (new.status = 'approved') then 'trainer' else 'overridden' end
       where id = r.id;
    end if;
  end if;
  return null;
end;
$$;
drop trigger if exists ai_on_progress on public.task_progress;
create trigger ai_on_progress after insert or update of status, proof on public.task_progress
  for each row execute function public.ai_on_progress();

-- Trainer: "Ask AI" for one submission (always assist).
create or replace function public.ai_request(p_student uuid, p_task_id text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_proof text;
  v_id    bigint;
begin
  if not public.has_perm('review') then raise exception 'You do not have permission to review work.'; end if;
  if not public._staff_can_see(p_student) then raise exception 'Student not found.'; end if;
  perform public._rate_limit('ai_request', 60, interval '1 hour');
  if not (select ai_enabled from public.app_settings where id = 1) then raise exception 'AI review is turned off (Settings → AI review).'; end if;
  select proof into v_proof from public.task_progress where student_id = p_student and task_id = p_task_id and status = 'submitted';
  if v_proof is null then raise exception 'This task is not waiting for review.'; end if;
  if not exists (select 1 from public.task_catalog where task_id = p_task_id) then raise exception 'Task texts are not synced yet. Open Settings → AI review once.'; end if;
  v_id := public._ai_enqueue(p_student, p_task_id, v_proof, 'assist');
  if v_id is null then raise exception 'Too many AI reviews for this student in the last hour.'; end if;
  perform public._kick_ai();
  return v_id;
end;
$$;

-- ---------------------------------------------------------------- Edge Function side (service key only)
create or replace function public.ai_claim(p_limit int default 3)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s      public.app_settings;
  v_ids  bigint[];
begin
  select * into s from public.app_settings where id = 1;
  -- Jobs stuck in "running" (function crashed) go back to the queue.
  update public.ai_reviews set status = 'queued' where status = 'running' and next_try_at < now() - interval '10 minutes';
  -- Submissions that were already reviewed or changed meanwhile are skipped.
  update public.ai_reviews a set status = 'skipped', finished_at = now(), error = 'No longer waiting for review'
   where a.status = 'queued'
     and not exists (select 1 from public.task_progress t where t.student_id = a.student_id and t.task_id = a.task_id
                      and t.status = 'submitted' and t.proof = a.proof);
  with picked as (
    select id from public.ai_reviews where status = 'queued' and next_try_at <= now()
     order by next_try_at, id limit greatest(1, least(p_limit, 10)) for update skip locked
  ), upd as (
    update public.ai_reviews a set status = 'running', attempts = attempts + 1, next_try_at = now()
      from picked where a.id = picked.id
    returning a.id
  )
  select array_agg(id) into v_ids from upd;
  return jsonb_build_object(
    'enabled', s.ai_enabled, 'model', s.ai_model, 'threshold', s.ai_threshold,
    'jobs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'mode', a.mode, 'proof', a.proof, 'attempts', a.attempts,
        'task', jsonb_build_object('title', c.title, 'description', c.description, 'hint', c.hint, 'type', c.proof,
                                   'level', c.level_title, 'track', c.track_id)))
        from public.ai_reviews a join public.task_catalog c on c.task_id = a.task_id
       where a.id = any (coalesce(v_ids, '{}'))), '[]'::jsonb));
end;
$$;

-- Result of one job. p_result:
--   { ok: true, decision, confidence, feedback, reasoning, flags[], model, final_mode: auto|assist }
--   { ok: false, error, retry_after_s, rate_limited }
create or replace function public.ai_finish(p_id bigint, p_result jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a        public.ai_reviews;
  c        public.task_catalog;
  v_status text;
  v_fb     text;
  v_left   int;
  n        public.task_catalog;
  v_url    text;
begin
  select * into a from public.ai_reviews where id = p_id for update;
  if a.id is null or a.status <> 'running' then return; end if;

  if not coalesce((p_result->>'ok')::boolean, false) then
    if coalesce((p_result->>'rate_limited')::boolean, false) then
      update public.ai_reviews set status = 'queued', attempts = greatest(attempts - 1, 0), error = left(p_result->>'error', 300),
             next_try_at = now() + make_interval(secs => least(greatest(coalesce((p_result->>'retry_after_s')::int, 60), 5), 3600))
       where id = p_id;
    elsif a.attempts < 3 then
      update public.ai_reviews set status = 'queued', error = left(p_result->>'error', 300),
             next_try_at = now() + make_interval(secs => coalesce((p_result->>'retry_after_s')::int, 60 * power(4, a.attempts)::int))
       where id = p_id;
    else
      update public.ai_reviews set status = 'failed', error = left(p_result->>'error', 300), finished_at = now() where id = p_id;
    end if;
    return;
  end if;

  update public.ai_reviews
     set status = 'done', finished_at = now(), error = null,
         decision = case when p_result->>'decision' in ('approve', 'changes') then p_result->>'decision' end,
         confidence = least(greatest(coalesce((p_result->>'confidence')::real, 0), 0), 1),
         feedback = left(p_result->>'feedback', 1500), reasoning = left(p_result->>'reasoning', 2000),
         flags = coalesce((select array_agg(left(x, 60)) from jsonb_array_elements_text(coalesce(p_result->'flags', '[]')) x), '{}'),
         model = left(p_result->>'model', 80),
         mode = case when p_result->>'final_mode' = 'auto' and a.mode = 'auto' then 'auto' else 'assist' end
   where id = p_id
  returning * into a;

  if a.mode = 'auto' and a.decision is not null and (select ai_enabled from public.app_settings where id = 1)
     and exists (select 1 from public.task_progress where student_id = a.student_id and task_id = a.task_id and status = 'submitted' and proof = a.proof) then
    v_status := case a.decision when 'approve' then 'approved' else 'changes_requested' end;
    v_fb := '🤖 ' || coalesce(a.feedback, '');
    update public.task_progress set status = v_status, feedback = v_fb, reviewed_by = null, reviewed_at = now()
     where student_id = a.student_id and task_id = a.task_id;
    update public.ai_reviews set applied = 'auto' where id = p_id;
    a.applied := 'auto';
    select * into c from public.task_catalog where task_id = a.task_id;
    v_url := '/app/level/' || c.level_slug;
    perform public._notify(a.student_id, 'review',
      case when v_status = 'approved' then '✅ Approved: ' else '✏️ Changes requested: ' end || c.title, v_fb, v_url, 'review:' || a.task_id);
    if v_status = 'approved' then
      select count(*) into v_left from public.task_catalog k
       where k.level_id = c.level_id
         and not exists (select 1 from public.task_progress tp where tp.student_id = a.student_id and tp.task_id = k.task_id and tp.status in ('done', 'approved'));
      if v_left = 0 then
        select * into n from public.task_catalog where track_id = c.track_id and level_no = c.level_no + 1 limit 1;
        if n.task_id is not null then
          perform public._notify(a.student_id, 'level', '🔓 Level ' || (c.level_no + 1) || ' unlocked: ' || n.level_title,
            'You finished Level ' || c.level_no || ' (' || c.level_title || '). On to the next one!', '/app/level/' || n.level_slug, 'review:' || a.task_id);
        else
          perform public._notify(a.student_id, 'level', '🏆 Roadmap complete!', 'You finished every level. Amazing work!', '/app', 'review:' || a.task_id);
        end if;
      end if;
    end if;
  end if;

  insert into public.audit_log (actor_id, actor_name, action, target_id, target_name, details)
  values (null, '🤖 AI reviewer', case when a.applied = 'auto' then 'ai.' || a.decision else 'ai.suggest' end,
          a.student_id, (select full_name from public.profiles where id = a.student_id),
          jsonb_build_object('task', a.task_id, 'decision', a.decision, 'confidence', a.confidence, 'mode', a.mode,
                             'feedback', a.feedback, 'reasoning', a.reasoning, 'flags', to_jsonb(a.flags), 'model', a.model));
end;
$$;

-- Every 5 minutes: retry waiting jobs (rate-limited or failed ones).
create or replace function public.ai_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.ai_reviews where status in ('queued', 'running') and next_try_at <= now()) then
    perform public._kick_ai();
  end if;
  delete from public.ai_reviews where created_at < now() - interval '180 days';
end;
$$;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'incubation-lms-ai') then perform cron.unschedule('incubation-lms-ai'); end if;
  perform cron.schedule('incubation-lms-ai', '*/5 * * * *', 'select public.ai_tick()');
end $$;

-- ---------------------------------------------------------------- task_progress guard: let the AI reviewer through
CREATE OR REPLACE FUNCTION public.task_progress_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  admin boolean := public.is_admin();
begin
  -- Deleting a trainer sets reviewed_by to null through the foreign key; let that through untouched.
  if tg_op = 'UPDATE' and pg_trigger_depth() > 1 and new.reviewed_by is null
     and (new.student_id, new.task_id, new.status, new.proof, new.feedback)
         is not distinct from (old.student_id, old.task_id, old.status, old.proof, old.feedback) then
    return new;
  end if;
  -- The AI reviewer (Edge Function with the service key, via ai_finish) sets status/feedback itself.
  if coalesce((select auth.jwt()) ->> 'role', '') = 'service_role' then
    new.updated_at := now();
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
$function$;

-- ---------------------------------------------------------------- grants
revoke all on function public._fn_url(text) from public, anon, authenticated;
revoke all on function public._ai_mode(text) from public, anon, authenticated;
revoke all on function public._kick_ai() from public, anon, authenticated;
revoke all on function public._ai_enqueue(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.ai_on_progress() from public, anon, authenticated;
revoke all on function public.ai_tick() from public, anon, authenticated;
revoke all on function public.ai_claim(int) from public, anon, authenticated;
revoke all on function public.ai_finish(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.ai_claim(int) to service_role;
grant execute on function public.ai_finish(bigint, jsonb) to service_role;
revoke all on function public.sync_task_catalog(text, jsonb) from public, anon;
revoke all on function public.set_ai_mode(text, text) from public, anon;
revoke all on function public.ai_request(uuid, text) from public, anon;
grant execute on function public.sync_task_catalog(text, jsonb) to authenticated;
grant execute on function public.set_ai_mode(text, text) to authenticated;
grant execute on function public.ai_request(uuid, text) to authenticated;

select ai_enabled, ai_model, ai_threshold, public._fn_url('ai-review') as ai_function_url from public.app_settings;
