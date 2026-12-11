-- =====================================================================
-- Incubation LMS — Item 18: announcements to trainers and to one person
-- =====================================================================
-- New audiences (besides all / batch / track students):
--   staff        all trainers
--   staff_batch  trainers who look after a batch (value: boys | girls)
--   everyone     students and trainers
--   person       one person (value: their profile id)
-- Who may send what (checked here, not only in the app):
--   super admin: any audience, any person.
--   trainer with "announcements": students in their batch scope (as before), one student in scope,
--   or a super admin. Only the super admin can address trainers (staff, staff_batch, everyone).
-- The sender never receives their own announcement. Reads are kept in announcement_reads so the
-- Sent list can show "Read by X of Y" (one request per page, see announcement_read_counts).
-- Idempotent: safe to run more than once.

-- ---------------------------------------------------------------- table changes
alter table public.announcements drop constraint if exists announcements_audience_check;
alter table public.announcements drop constraint if exists announcements_check;
alter table public.announcements add column if not exists audience_label text check (char_length(audience_label) <= 120);
alter table public.announcements add column if not exists reach int not null default 0;

alter table public.announcements drop constraint if exists announcements_audience_ok;
alter table public.announcements add constraint announcements_audience_ok check (coalesce(
  case audience
    when 'all' then audience_value is null
    when 'staff' then audience_value is null
    when 'everyone' then audience_value is null
    when 'batch' then audience_value in ('boys', 'girls')
    when 'staff_batch' then audience_value in ('boys', 'girls')
    when 'track' then audience_value is not null and char_length(audience_value) <= 40
    when 'person' then audience_value ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    else false
  end, false));  -- a missing value must fail (a CHECK lets NULL through)

-- Students never need reach / read numbers: only these columns are readable directly.
revoke select on public.announcements from authenticated;
grant select (id, created_by, title, body, audience, audience_value, audience_label, created_at) on public.announcements to authenticated;

create table if not exists public.announcement_reads (
  announcement_id uuid not null references public.announcements (id) on delete cascade,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  read_at         timestamptz not null default now(),
  primary key (announcement_id, user_id)
);
create index if not exists announcement_reads_user_idx on public.announcement_reads (user_id);
alter table public.announcement_reads enable row level security;
drop policy if exists "announcement_reads: own" on public.announcement_reads;
create policy "announcement_reads: own" on public.announcement_reads
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.announcement_reads from anon, authenticated;
grant select on public.announcement_reads to authenticated;

-- ---------------------------------------------------------------- who an announcement is for
create or replace function public._ann_for(p_aud text, p_val text, p_id uuid, p_role text, p_batch text, p_track text, p_batches text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case p_aud
    when 'all' then p_role = 'student'
    when 'batch' then p_role = 'student' and p_batch = p_val
    when 'track' then p_role = 'student' and p_track = p_val
    when 'staff' then p_role = 'admin'
    when 'staff_batch' then p_role = 'admin' and p_val = any (coalesce(p_batches, '{}'))
    when 'everyone' then true
    when 'person' then p_id::text = p_val
    else false
  end
$$;

-- Is this announcement addressed to me (and not sent by me)?
create or replace function public._ann_is_mine(p_aud text, p_val text, p_by uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles me
                  where me.id = (select auth.uid()) and me.is_active and p_by is distinct from me.id
                    and public._ann_for(p_aud, p_val, me.id, me.role, me.batch, me.track_id, me.batches))
$$;

-- May I (staff) send / delete / see the numbers of an announcement with this audience?
create or replace function public._ann_can_manage(p_aud text, p_val text, p_by uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_perm('announcements') and (
    public.is_super_admin()
    or p_by = (select auth.uid())
    or (p_aud in ('all', 'track') and public._my_full_scope())
    or (p_aud = 'batch' and p_val = any (public._my_batches()))
    or (p_aud = 'person' and p_val::uuid = any (public._my_student_ids())))
$$;

-- May I send to this audience? (The trigger below also checks the person exists.)
create or replace function public._ann_can_send(p_aud text, p_val text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_perm('announcements') and (
    public.is_super_admin()
    or (p_aud in ('all', 'track') and public._my_full_scope())
    or (p_aud = 'batch' and p_val = any (public._my_batches()))
    or (p_aud = 'person' and (p_val::uuid = any (public._my_student_ids())
                              or exists (select 1 from public.profiles s where s.id = p_val::uuid and s.role = 'super_admin' and s.is_active))))
$$;

-- ---------------------------------------------------------------- policies
drop policy if exists "announcements: read relevant" on public.announcements;
create policy "announcements: read relevant" on public.announcements
  for select to authenticated
  using (
    (select public._ann_is_mine(audience, audience_value, created_by))
    or created_by = (select auth.uid())
    or (select public.is_super_admin())
    -- staff see what their students see (as before), and one-person posts to their students
    or ((select public.is_admin()) and (audience in ('all', 'track')
                                        or (audience = 'batch' and audience_value = any ((select public._my_batches())::text[]))
                                        or (audience = 'person' and audience_value::uuid = any ((select public._my_student_ids())::uuid[]))))
  );

drop policy if exists "announcements: admins write" on public.announcements;
create policy "announcements: admins write" on public.announcements
  for insert to authenticated
  with check (created_by = (select auth.uid()) and (select public._ann_can_send(audience, audience_value)));

drop policy if exists "announcements: admins delete" on public.announcements;
create policy "announcements: admins delete" on public.announcements
  for delete to authenticated
  using ((select public._ann_can_manage(audience, audience_value, created_by)));

-- ---------------------------------------------------------------- before insert: label, reach, checks
create or replace function public.announcement_prepare()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  perform public._rate_limit('announcement.send', 40, interval '1 hour');
  if new.audience = 'person' then
    select full_name into v_name from public.profiles where id = new.audience_value::uuid and is_active;
    if v_name is null then raise exception 'That person was not found or is paused.'; end if;
    if new.audience_value::uuid = new.created_by then raise exception 'You cannot send an announcement to yourself.'; end if;
  end if;
  new.audience_label := case new.audience
    when 'all' then 'All students'
    when 'batch' then initcap(new.audience_value) || ' batch'
    when 'track' then coalesce(public._track_title(new.audience_value), 'One field')
    when 'staff' then 'All trainers'
    when 'staff_batch' then 'Trainers: ' || initcap(new.audience_value)
    when 'everyone' then 'Everyone'
    when 'person' then v_name
  end;
  select count(*) into new.reach from public.profiles p
   where p.is_active and p.id is distinct from new.created_by
     and public._ann_for(new.audience, new.audience_value, p.id, p.role, p.batch, p.track_id, p.batches);
  return new;
end;
$$;
drop trigger if exists announcement_prepare on public.announcements;
create trigger announcement_prepare before insert on public.announcements
  for each row execute function public.announcement_prepare();

-- New announcement → push to everyone it is for (not the sender). Staff open the dashboard.
create or replace function public.announcement_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._notify(p.id, 'announcement', new.title, left(new.body, 300),
                         case when p.role = 'student' then '/app' else '/admin' end, 'announcement:' || new.id)
     from public.profiles p
    where p.is_active and p.id is distinct from new.created_by
      and public._ann_for(new.audience, new.audience_value, p.id, p.role, p.batch, p.track_id, p.batches);
  return null;
end;
$$;

create or replace function public.announcement_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public._audit('announcement.send', case when new.audience = 'person' then new.audience_value::uuid end,
      jsonb_build_object('title', new.title, 'audience', new.audience, 'value', new.audience_value, 'to', new.audience_label, 'reach', new.reach));
    return new;
  end if;
  perform public._audit('announcement.delete', case when old.audience = 'person' then old.audience_value::uuid end,
    jsonb_build_object('title', old.title, 'audience', old.audience, 'to', old.audience_label));
  return old;
end;
$$;

-- Older announcements: label and reach as if sent now (reach counts today's recipients).
update public.announcements a
   set audience_label = case a.audience when 'all' then 'All students' when 'batch' then initcap(a.audience_value) || ' batch'
                                        else coalesce(public._track_title(a.audience_value), 'One field') end,
       reach = (select count(*) from public.profiles p
                 where p.is_active and p.id is distinct from a.created_by
                   and public._ann_for(a.audience, a.audience_value, p.id, p.role, p.batch, p.track_id, p.batches))
 where a.audience_label is null;

-- ---------------------------------------------------------------- RPCs
-- My inbox (students: home screen; staff: dashboard card): last 30 days, newest first, with read state.
create or replace function public.my_announcements()
returns table (id uuid, title text, body text, created_at timestamptz, sender text, is_read boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.title, a.body, a.created_at, s.full_name, r.user_id is not null
    from public.announcements a
    left join public.profiles s on s.id = a.created_by
    left join public.announcement_reads r on r.announcement_id = a.id and r.user_id = (select auth.uid())
   where a.created_at > now() - interval '30 days'
     and public._ann_is_mine(a.audience, a.audience_value, a.created_by)
   order by a.created_at desc
   limit 30
$$;

create or replace function public.mark_announcements_read(p_ids uuid[])
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare v_n int;
begin
  if (select auth.uid()) is null then raise exception 'Not signed in.'; end if;
  if coalesce(cardinality(p_ids), 0) > 100 then raise exception 'Too many at once.'; end if;
  insert into public.announcement_reads (announcement_id, user_id)
  select a.id, (select auth.uid()) from public.announcements a
   where a.id = any (p_ids) and public._ann_is_mine(a.audience, a.audience_value, a.created_by)
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- "Read by X of Y" for a page of the Sent list, in one request. Only rows the caller may manage.
create or replace function public.announcement_read_counts(p_ids uuid[])
returns table (id uuid, reach int, reads int)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.reach, (select count(*)::int from public.announcement_reads r where r.announcement_id = a.id)
    from public.announcements a
   where a.id = any (p_ids[1:100]) and public._ann_can_manage(a.audience, a.audience_value, a.created_by)
$$;

-- ---------------------------------------------------------------- grants
revoke all on function public._ann_for(text, text, uuid, text, text, text, text[]) from public, anon;
revoke all on function public._ann_is_mine(text, text, uuid) from public, anon;
revoke all on function public._ann_can_manage(text, text, uuid) from public, anon;
revoke all on function public._ann_can_send(text, text) from public, anon;
grant execute on function public._ann_is_mine(text, text, uuid) to authenticated;
grant execute on function public._ann_can_manage(text, text, uuid) to authenticated;
grant execute on function public._ann_can_send(text, text) to authenticated;
revoke all on function public.announcement_prepare() from public, anon, authenticated;
revoke all on function public.announcement_notify() from public, anon, authenticated;
revoke all on function public.announcement_audit() from public, anon, authenticated;
revoke all on function public.my_announcements() from public, anon;
revoke all on function public.mark_announcements_read(uuid[]) from public, anon;
revoke all on function public.announcement_read_counts(uuid[]) from public, anon;
grant execute on function public.my_announcements() to authenticated;
grant execute on function public.mark_announcements_read(uuid[]) to authenticated;
grant execute on function public.announcement_read_counts(uuid[]) to authenticated;
