-- Item 26: AI review fixes.
--  * task_progress.proof_note: optional "What did you build?" (2–3 lines) a student adds to a link; given to the AI
--    (ai_claim) and shown to trainers (review queue, Check AI decisions).
--  * ai_checks: also lists work the AI approved without being able to read it ("not AI-checked"), with the note.
-- Pairs with the ai-review Edge Function from the same commit (redeploy it).

alter table public.task_progress add column if not exists proof_note text;
alter table public.task_progress drop constraint if exists task_progress_proof_note_len;
alter table public.task_progress add constraint task_progress_proof_note_len check (char_length(proof_note) <= 400);

-- ---------------------------------------------------------------- the job now carries the note
create or replace function public.ai_claim(p_limit integer default 3)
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
    'enabled', s.ai_enabled, 'model', s.ai_model, 'threshold', s.ai_threshold, 'full_auto', s.ai_full_auto,
    'jobs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'mode', a.mode, 'proof', a.proof, 'attempts', a.attempts,
        'note', (select nullif(btrim(t.proof_note), '') from public.task_progress t
                  where t.student_id = a.student_id and t.task_id = a.task_id),
        'task', jsonb_build_object('title', c.title, 'description', c.description, 'hint', c.hint, 'type', c.proof,
                                   'level', c.level_title, 'track', c.track_id)))
        from public.ai_reviews a join public.task_catalog c on c.task_id = a.task_id
       where a.id = any (coalesce(v_ids, '{}'))), '[]'::jsonb));
end;
$$;
revoke all on function public.ai_claim(integer) from public, anon, authenticated;

-- ---------------------------------------------------------------- spot checks: + not AI-checked, + the note
drop function if exists public.ai_checks();
create function public.ai_checks()
returns table (id bigint, student_id uuid, full_name text, batch text, track_id text, avatar_version int, task_id text,
               task_title text, level_title text, proof text, decision text, confidence real, feedback text,
               reasoning text, flags text[], decided_at timestamptz, status text, proof_note text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_perm('review') then raise exception 'You do not have permission to review.' using errcode = '42501'; end if;
  return query
    select a.id, p.id, p.full_name, p.batch, p.track_id, p.avatar_version, a.task_id, c.title, c.level_title, a.proof,
           a.decision, a.confidence, a.feedback, a.reasoning, a.flags, a.finished_at, t.status, t.proof_note
      from public.ai_reviews a
      join public.profiles p on p.id = a.student_id
      left join public.task_catalog c on c.task_id = a.task_id
      join public.task_progress t on t.student_id = a.student_id and t.task_id = a.task_id
     where a.applied = 'auto' and a.checked_at is null and a.status = 'done'
       and a.flags && array['low confidence', 'possible prompt injection', 'page not reachable', 'cannot see the content', 'not AI-checked']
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

notify pgrst, 'reload schema';
