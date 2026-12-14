-- Item 24: fully automatic AI review (super admin switch, default OFF) + "Check AI decisions" for spot checks.
-- With it on, every link / text task is decided by the AI (except tasks a trainer set to "manual"); the
-- ai-review Edge Function (redeploy it) also opens public web pages, and decides low-confidence, unreachable
-- and suspicious submissions itself (the last two always "request changes"). Trainers can override as before.

alter table public.app_settings add column if not exists ai_full_auto boolean not null default false;
grant update (ai_full_auto) on public.app_settings to authenticated;

-- Only the super admin may flip it; every change is audited.
create or replace function public.app_settings_full_auto()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.ai_full_auto is distinct from old.ai_full_auto then
    if (select auth.uid()) is not null and not public.is_super_admin() then
      raise exception 'Only the super admin can change fully automatic AI review.' using errcode = '42501';
    end if;
    if (select auth.uid()) is not null then
      perform public._audit('ai.full_auto', null, jsonb_build_object('on', new.ai_full_auto));
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists app_settings_full_auto on public.app_settings;
create trigger app_settings_full_auto before update on public.app_settings
  for each row execute function public.app_settings_full_auto();

-- Mode for a task: an explicit "manual" always wins; with fully automatic on, every link / text task is "auto".
create or replace function public._ai_mode(p_task_id text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when (select mode from public.ai_task_modes where task_id = p_task_id) = 'manual' then 'manual'
    when (select ai_full_auto from public.app_settings where id = 1)
         and exists (select 1 from public.task_catalog where task_id = p_task_id and proof in ('link', 'text')) then 'auto'
    else coalesce((select mode from public.ai_task_modes where task_id = p_task_id),
                  (select case proof when 'text' then 'auto' when 'link' then 'assist' else 'manual' end
                     from public.task_catalog where task_id = p_task_id),
                  'manual')
  end
$$;

create or replace function public.ai_claim(p_limit integer DEFAULT 3)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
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
    'enabled', s.ai_enabled, 'model', s.ai_model, 'threshold', s.ai_threshold, 'full_auto', s.ai_full_auto,
    'jobs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'mode', a.mode, 'proof', a.proof, 'attempts', a.attempts,
        'task', jsonb_build_object('title', c.title, 'description', c.description, 'hint', c.hint, 'type', c.proof,
                                   'level', c.level_title, 'track', c.track_id)))
        from public.ai_reviews a join public.task_catalog c on c.task_id = a.task_id
       where a.id = any (coalesce(v_ids, '{}'))), '[]'::jsonb));
end;
$$;

-- Spot checks: a trainer marks an AI decision as looked at.
alter table public.ai_reviews add column if not exists checked_by uuid references public.profiles (id) on delete set null;
alter table public.ai_reviews add column if not exists checked_at timestamptz;
create index if not exists ai_reviews_checked_by_idx on public.ai_reviews (checked_by);

-- AI decisions applied on their own that deserve a look: low confidence, suspected prompt injection, or a page
-- the AI could not open. Only students in scope; gone once a trainer re-reviewed the task or marked it checked.
create or replace function public.ai_checks()
returns table (id bigint, student_id uuid, full_name text, batch text, track_id text, avatar_version int, task_id text,
               task_title text, level_title text, proof text, decision text, confidence real, feedback text,
               reasoning text, flags text[], decided_at timestamptz, status text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_perm('review') then raise exception 'You do not have permission to review.' using errcode = '42501'; end if;
  return query
    select a.id, p.id, p.full_name, p.batch, p.track_id, p.avatar_version, a.task_id, c.title, c.level_title, a.proof,
           a.decision, a.confidence, a.feedback, a.reasoning, a.flags, a.finished_at, t.status
      from public.ai_reviews a
      join public.profiles p on p.id = a.student_id
      left join public.task_catalog c on c.task_id = a.task_id
      join public.task_progress t on t.student_id = a.student_id and t.task_id = a.task_id
     where a.applied = 'auto' and a.checked_at is null and a.status = 'done'
       and a.flags && array['low confidence', 'possible prompt injection', 'page not reachable', 'cannot see the content']
       and a.finished_at > now() - interval '60 days'
       and a.student_id = any (public._my_student_ids())
       and t.proof is not distinct from a.proof
       and (t.reviewed_by is null or t.reviewed_at <= a.finished_at)
     order by a.finished_at desc
     limit 200;
end;
$$;
revoke all on function public.ai_checks() from public, anon;
grant execute on function public.ai_checks() to authenticated;

create or replace function public.ai_mark_checked(p_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare a public.ai_reviews;
begin
  if not public.has_perm('review') then raise exception 'You do not have permission to review.' using errcode = '42501'; end if;
  select * into a from public.ai_reviews where id = p_id;
  if a.id is null or not public._staff_can_see(a.student_id) then raise exception 'You cannot see this student.'; end if;
  perform public._rate_limit('ai_mark_checked', 600, interval '1 hour');
  update public.ai_reviews set checked_by = (select auth.uid()), checked_at = now() where id = p_id;
  perform public._audit('ai.checked', a.student_id, jsonb_build_object('task', a.task_id, 'decision', a.decision, 'flags', to_jsonb(a.flags)));
end;
$$;
revoke all on function public.ai_mark_checked(bigint) from public, anon;
grant execute on function public.ai_mark_checked(bigint) to authenticated;

notify pgrst, 'reload schema';
