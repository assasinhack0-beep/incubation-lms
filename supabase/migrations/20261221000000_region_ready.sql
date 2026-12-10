-- =====================================================================
-- Incubation LMS — nothing project-specific in the database.
-- The Edge Function address (push_url; ai-review is derived from it) used to default to the Tokyo project.
-- Now it has no default: a trainer with the settings permission presses "Use this project" in Settings,
-- which stores this project's address (the one the app itself talks to). Until then, pushes and AI simply
-- wait. After a move to a new project, the same button points everything at the new project.
-- See docs/MIGRATE_REGION.md. Paste this whole file into Supabase → SQL Editor → Run. Safe to re-run.
-- =====================================================================

alter table public.app_settings alter column push_url drop default;
alter table public.app_settings alter column push_url drop not null;

-- p_url: the project URL the app uses, e.g. https://abcdefghijklmnopqrst.supabase.co
create or replace function public.set_project_url(p_url text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_base text := rtrim(trim(p_url), '/');
  v_old  text;
begin
  if not public.has_perm('settings') then raise exception 'You do not have permission to change settings.'; end if;
  if not public._aal_ok() then raise exception 'Verify your sign-in code first.'; end if;
  if v_base !~ '^https://[a-z0-9]{20}\.supabase\.co$' then
    raise exception 'That is not a Supabase project address (https://<project-ref>.supabase.co).';
  end if;
  select push_url into v_old from public.app_settings where id = 1;
  update public.app_settings set push_url = v_base || '/functions/v1/push', updated_at = now() where id = 1;
  if v_old is distinct from v_base || '/functions/v1/push' then
    perform public._audit('settings.project_url', null, jsonb_build_object('from', v_old, 'to', v_base || '/functions/v1/push'));
  end if;
  return v_base || '/functions/v1/push';
end;
$$;

revoke all on function public.set_project_url(text) from public, anon;
grant execute on function public.set_project_url(text) to authenticated;
