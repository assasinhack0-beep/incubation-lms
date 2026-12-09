-- =====================================================================
-- Incubation LMS — Profile photos (Supabase Storage bucket "avatars").
-- One small square WebP per person at avatars/<user id> (the app crops and shrinks it to 256 px, ~30 KB).
-- Everyone signed in can see photos; a person changes only their own; trainers with "Edit students"
-- can replace or remove photos of students in their batches; the super admin can for anyone.
-- profiles.avatar_version goes up on every change, so browsers fetch a photo once per version.
-- Paste this whole file into Supabase → SQL Editor → Run. Safe to re-run. Needs the five earlier migrations.
-- =====================================================================

alter table public.profiles add column if not exists avatar_version int;

-- Private bucket (signed-in only), 100 KB max per file, images only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 102400, array['image/webp', 'image/jpeg'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- May the signed-in person write the photo object named p_name (= a user id)?
create or replace function public._can_edit_avatar(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v uuid;
begin
  if p_name is null or p_name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
  v := p_name::uuid;
  if v = (select auth.uid()) then
    return exists (select 1 from public.profiles where id = v and is_active);
  end if;
  if public.is_super_admin() then return exists (select 1 from public.profiles where id = v); end if;
  return (public.has_perm('students.edit') or public.has_perm('students.delete')) and public._staff_can_see(v);
end;
$$;

drop policy if exists "avatars: signed-in read" on storage.objects;
create policy "avatars: signed-in read" on storage.objects
  for select to authenticated using (bucket_id = 'avatars');

drop policy if exists "avatars: own or staff insert" on storage.objects;
create policy "avatars: own or staff insert" on storage.objects
  for insert to authenticated with check (bucket_id = 'avatars' and (select public._can_edit_avatar(name)));

drop policy if exists "avatars: own or staff update" on storage.objects;
create policy "avatars: own or staff update" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (select public._can_edit_avatar(name)))
  with check (bucket_id = 'avatars' and (select public._can_edit_avatar(name)));

drop policy if exists "avatars: own or staff delete" on storage.objects;
create policy "avatars: own or staff delete" on storage.objects
  for delete to authenticated using (bucket_id = 'avatars' and (select public._can_edit_avatar(name)));

-- Called by the app after uploading (p_present = true) or removing (false) a photo.
create or replace function public.set_avatar(p_user uuid, p_present boolean)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare v int;
begin
  if not public._can_edit_avatar(p_user::text) then raise exception 'You cannot change this photo.'; end if;
  if p_present and not exists (select 1 from storage.objects where bucket_id = 'avatars' and name = p_user::text) then
    raise exception 'Upload the photo first.';
  end if;
  update public.profiles
     set avatar_version = case when p_present then coalesce(avatar_version, 0) + 1 end
   where id = p_user
  returning avatar_version into v;
  if p_user <> (select auth.uid()) then
    perform public._audit(case when p_present then 'user.photo' else 'user.photo_remove' end, p_user);
  end if;
  return v;
end;
$$;

-- Overview now also returns avatar_version.
drop function if exists public.admin_overview();
create function public.admin_overview()
returns table (
  id uuid, email text, full_name text, role text, track_id text, batch text,
  is_active boolean, created_at timestamptz, last_seen_at timestamptz,
  done_ids text[], pending_count int, changes_count int,
  last_activity timestamptz, touches_7d int, replies_7d int, outreach_days_7d int,
  permissions text[], batches text[], avatar_version int
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_ids uuid[] := public._my_student_ids();
begin
  if not public.is_admin() then raise exception 'Only trainers can view the overview.'; end if;
  return query
  select p.id, p.email, p.full_name, p.role, p.track_id, p.batch, p.is_active, p.created_at, p.last_seen_at,
         coalesce(tp.done_ids, '{}'::text[]), coalesce(tp.pending_count, 0), coalesce(tp.changes_count, 0),
         greatest(tp.last_activity, ol.last_activity),
         coalesce(ol.touches, 0), coalesce(ol.replies, 0), coalesce(ol.days, 0),
         p.permissions, case when p.role = 'admin' then p.batches end, p.avatar_version
    from public.profiles p
    left join lateral (
      select array_agg(t.task_id) filter (where t.status in ('done', 'approved')) as done_ids,
             (count(*) filter (where t.status = 'submitted'))::int as pending_count,
             (count(*) filter (where t.status = 'changes_requested'))::int as changes_count,
             max(t.updated_at) as last_activity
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

revoke all on function public._can_edit_avatar(text) from public, anon;
revoke all on function public.set_avatar(uuid, boolean) from public, anon;
revoke all on function public.admin_overview() from public, anon;
grant execute on function public._can_edit_avatar(text) to authenticated;
grant execute on function public.set_avatar(uuid, boolean) to authenticated;
grant execute on function public.admin_overview() to authenticated;

select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'avatars';
