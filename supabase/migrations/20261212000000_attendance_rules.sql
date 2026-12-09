-- =====================================================================
-- Incubation LMS — Attendance rules (late, auto-absent, two reminders) and leave requests.
-- Paste this whole file into Supabase → SQL Editor → Run. Safe to re-run.
-- Needs the three earlier migrations.
-- =====================================================================

-- ---------------------------------------------------------------- settings: class days, window, late time
-- First run only: Mon–Thu, 15:00–21:00 Pakistan time, late after 15:20. Later runs never undo the admin's edits.
do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'app_settings' and column_name = 'att_late_after') then
    alter table public.app_settings add column att_late_after time;
    update public.app_settings
       set att_days = '{1,2,3,4}', att_start = '15:00', att_end = '21:00', att_late_after = '15:20'
     where id = 1;
  end if;
end $$;

alter table public.app_settings alter column att_days set default '{1,2,3,4}';
alter table public.app_settings alter column att_start set default '15:00';
alter table public.app_settings alter column att_end set default '21:00';
alter table public.app_settings alter column att_late_after set default '15:20';
alter table public.app_settings drop constraint if exists app_settings_late_check;
alter table public.app_settings add constraint app_settings_late_check check (
  att_late_after is null
  or ((att_start is null or att_late_after >= att_start) and (att_end is null or att_late_after <= att_end)));

-- Staff with the settings permission edit it like the other attendance columns (RLS still applies).
grant update (att_late_after) on public.app_settings to authenticated;

-- ---------------------------------------------------------------- attendance: 'late'
alter table public.attendance drop constraint if exists attendance_status_check;
alter table public.attendance add constraint attendance_status_check
  check (status in ('present', 'late', 'absent', 'leave'));

-- Notification types: leave requests (staff) and leave decisions (students).
alter table public.profiles drop constraint if exists profiles_notify_off_check;
alter table public.profiles add constraint profiles_notify_off_check
  check (notify_off <@ '{attendance,streak,review,level,announcement,submissions,summary,leave}'::text[]);

create or replace function public.app_config()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'att_configured', s.att_lat is not null,
    'att_place', s.att_place,
    'att_radius_m', s.att_radius_m,
    'att_start', to_char(s.att_start, 'HH24:MI'),
    'att_end', to_char(s.att_end, 'HH24:MI'),
    'att_late_after', to_char(s.att_late_after, 'HH24:MI'),
    'att_days', to_jsonb(s.att_days),
    'att_since', s.att_since,
    'vapid_public_key', s.vapid_public_key,
    'today', public.pk_today()
  )
  from public.app_settings s
  where s.id = 1 and (select auth.uid()) is not null;
$$;

create or replace function public.mark_attendance(p_lat double precision, p_lng double precision, p_accuracy double precision)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me     public.profiles;
  s      public.app_settings;
  v_now  timestamp := public.pk_now();
  v_day  date := v_now::date;
  v_dist double precision;
  v_row  public.attendance;
begin
  select * into me from public.profiles where id = (select auth.uid());
  if me.id is null or not me.is_active then raise exception 'Your account is not active.'; end if;
  if me.role <> 'student' then raise exception 'Only students mark attendance.'; end if;

  select * into s from public.app_settings where id = 1;
  if s.att_lat is null then raise exception 'Attendance is not set up yet. Ask your trainer to set the location.'; end if;
  if not (extract(isodow from v_day)::int = any (s.att_days)) then
    raise exception 'There is no class today (%), so attendance is closed.', to_char(v_day, 'FMDay');
  end if;
  if s.att_start is not null and v_now::time < s.att_start then
    raise exception 'Attendance opens at %.', public._fmt_time(s.att_start);
  end if;
  if s.att_end is not null and v_now::time > s.att_end then
    raise exception 'Attendance closed at % today.', public._fmt_time(s.att_end);
  end if;

  select * into v_row from public.attendance where student_id = me.id and day = v_day;
  if v_row.student_id is not null then
    if v_row.status in ('present', 'late') then
      raise exception 'Already marked today at %.', to_char(v_row.marked_at at time zone 'Asia/Karachi', 'FMHH12:MI AM');
    end if;
    if v_row.status = 'leave' then raise exception 'You are on approved leave today.'; end if;
    raise exception 'Your trainer already recorded today as "%".', v_row.status;
  end if;

  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Could not read your location. Please try again.';
  end if;
  if p_accuracy is null or p_accuracy <= 0 or p_accuracy > s.att_radius_m then
    raise exception 'Your GPS is not accurate enough (±% m, needs ±% m or better). Turn on precise location, go near a window or outside, and try again.',
      coalesce(round(p_accuracy)::text, '?'), s.att_radius_m;
  end if;

  v_dist := 2 * 6371000 * asin(sqrt(
      power(sin(radians(p_lat - s.att_lat) / 2), 2)
    + cos(radians(s.att_lat)) * cos(radians(p_lat)) * power(sin(radians(p_lng - s.att_lng) / 2), 2)
  ));
  if v_dist > s.att_radius_m then
    raise exception 'You are % m away from %. Come within % m to mark attendance.',
      round(v_dist), coalesce(nullif(s.att_place, ''), 'the center'), s.att_radius_m;
  end if;

  insert into public.attendance (student_id, day, status, source, marked_at, distance_m, accuracy_m)
  values (me.id, v_day,
          case when s.att_late_after is not null and v_now::time > s.att_late_after then 'late' else 'present' end,
          'gps', now(), round(v_dist), round(p_accuracy))
  returning * into v_row;

  return jsonb_build_object('day', v_row.day, 'status', v_row.status, 'marked_at', v_row.marked_at,
                            'distance_m', v_row.distance_m, 'accuracy_m', v_row.accuracy_m);
end;
$$;

create or replace function public.admin_set_attendance(p_student uuid, p_day date, p_status text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare old public.attendance;
begin
  if not public.has_perm('attendance') then raise exception 'You do not have permission to manage attendance.'; end if;
  if not public._staff_can_see(p_student) then raise exception 'Student not found.'; end if;
  if p_day > public.pk_today() and p_status is distinct from 'leave' then
    raise exception 'Only leave can be set for a future day.';
  end if;
  select * into old from public.attendance where student_id = p_student and day = p_day;
  if p_status is null then
    delete from public.attendance where student_id = p_student and day = p_day;
  else
    if p_status not in ('present', 'late', 'absent', 'leave') then raise exception 'Unknown status.'; end if;
    insert into public.attendance (student_id, day, status, source, marked_at, note, marked_by)
    values (p_student, p_day, p_status, 'manual', now(), nullif(btrim(p_note), ''), (select auth.uid()))
    on conflict (student_id, day) do update
      set status = excluded.status, source = 'manual', note = excluded.note, marked_by = excluded.marked_by;
  end if;
  perform public._audit('attendance.set', p_student,
    jsonb_build_object('day', p_day, 'from', old.status, 'to', p_status, 'note', nullif(btrim(p_note), '')));
end;
$$;

-- ---------------------------------------------------------------- scope helpers
-- Which students a staff member may see and act on. (Batch scoping arrives in a later migration;
-- today every staff member sees every student.)
create or replace function public._staff_can_see(p_student uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin() and exists (select 1 from public.profiles where id = p_student and role = 'student')
$$;

-- Staff with a permission who look after this student (used for notifications).
create or replace function public._staff_for(p_perm text, p_student uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select x from public._staff_with(p_perm) x
$$;

-- ---------------------------------------------------------------- "Late comer" badge
-- Students with 4+ late days in a calendar month. Everyone signed in may see it:
-- students see their own batch, staff see the students they look after. Resets every month.
create or replace function public.late_comers(p_month date default null)
returns table (student_id uuid, full_name text, batch text, lates int)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me      public.profiles;
  v_from  date := date_trunc('month', coalesce(p_month, public.pk_today()))::date;
begin
  select * into me from public.profiles where id = (select auth.uid());
  if me.id is null or not me.is_active then return; end if;
  return query
    select p.id, p.full_name, p.batch, count(*)::int
      from public.attendance a join public.profiles p on p.id = a.student_id
     where a.status = 'late' and a.day >= v_from and a.day < (v_from + interval '1 month')::date
       and p.role = 'student' and p.is_active
       and case when me.role = 'student' then p.batch is not distinct from me.batch
                else public._staff_can_see(p.id) end
     group by p.id, p.full_name, p.batch
    having count(*) >= 4
     order by count(*) desc, p.full_name;
end;
$$;

-- ---------------------------------------------------------------- leave requests
create table if not exists public.leave_requests (
  id            bigint generated always as identity primary key,
  student_id    uuid not null references public.profiles (id) on delete cascade,
  day_from      date not null,
  day_to        date not null,
  reason        text not null check (char_length(btrim(reason)) between 3 and 500),
  status        text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  decided_by    uuid references public.profiles (id) on delete set null,
  decided_at    timestamptz,
  decision_note text check (char_length(decision_note) <= 300),
  created_at    timestamptz not null default now(),
  check (day_to >= day_from and day_to - day_from <= 30)
);

create index if not exists leave_requests_student_idx on public.leave_requests (student_id, created_at desc);
create index if not exists leave_requests_pending_idx on public.leave_requests (created_at) where status = 'pending';

alter table public.leave_requests enable row level security;

drop policy if exists "leave: read own or staff" on public.leave_requests;
create policy "leave: read own or staff" on public.leave_requests
  for select to authenticated
  using (student_id = (select auth.uid()) or (select public._staff_can_see(student_id)));

-- All writes go through the functions below.
revoke all on public.leave_requests from anon;
revoke insert, update, delete on public.leave_requests from authenticated;
grant select on public.leave_requests to authenticated;

create or replace function public.request_leave(p_from date, p_to date, p_reason text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  me     public.profiles;
  v_id   bigint;
  v_today date := public.pk_today();
begin
  select * into me from public.profiles where id = (select auth.uid());
  if me.id is null or not me.is_active or me.role <> 'student' then raise exception 'Only students can request leave.'; end if;
  if p_from is null or p_to is null or p_to < p_from then raise exception 'Pick a valid date range.'; end if;
  if p_from < v_today - 7 then raise exception 'Leave can be requested for at most 7 days back.'; end if;
  if p_to > v_today + 60 then raise exception 'Leave can be requested at most 60 days ahead.'; end if;
  if p_to - p_from > 30 then raise exception 'One request can cover at most 31 days.'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'Please write a short reason.'; end if;
  if (select count(*) from public.leave_requests where student_id = me.id and status = 'pending') >= 5 then
    raise exception 'You already have 5 requests waiting. Wait for a decision first.';
  end if;
  if exists (select 1 from public.leave_requests
              where student_id = me.id and status in ('pending', 'approved')
                and day_from <= p_to and day_to >= p_from) then
    raise exception 'You already have a request for some of these days.';
  end if;

  insert into public.leave_requests (student_id, day_from, day_to, reason)
  values (me.id, p_from, p_to, left(btrim(p_reason), 500))
  returning id into v_id;

  perform public._notify(x, 'leave', '🗓️ Leave request from ' || me.full_name,
      public._leave_days_text(p_from, p_to) || ': ' || left(btrim(p_reason), 120), '/admin/attendance', 'leave:' || v_id)
    from public._staff_for('attendance', me.id) x;
  return v_id;
end;
$$;

create or replace function public._leave_days_text(p_from date, p_to date)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p_from = p_to then to_char(p_from, 'Dy DD Mon')
              else to_char(p_from, 'DD Mon') || ' – ' || to_char(p_to, 'DD Mon') end
$$;

create or replace function public.cancel_leave(p_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.leave_requests set status = 'cancelled'
   where id = p_id and student_id = (select auth.uid()) and status = 'pending';
  if not found then raise exception 'Only your own waiting requests can be cancelled.'; end if;
end;
$$;

create or replace function public.decide_leave(p_id bigint, p_approve boolean, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r      public.leave_requests;
  s      public.app_settings;
  v_n    int := 0;
begin
  if not public.has_perm('attendance') then raise exception 'You do not have permission to manage attendance.'; end if;
  select * into r from public.leave_requests where id = p_id for update;
  if r.id is null or not public._staff_can_see(r.student_id) then raise exception 'Request not found.'; end if;
  if r.status <> 'pending' then raise exception 'This request was already %.', r.status; end if;
  if not p_approve and char_length(btrim(coalesce(p_note, ''))) = 0 then
    raise exception 'Tell the student why the leave is not approved.';
  end if;

  update public.leave_requests
     set status = case when p_approve then 'approved' else 'rejected' end,
         decided_by = (select auth.uid()), decided_at = now(), decision_note = nullif(left(btrim(p_note), 300), '')
   where id = p_id;

  if p_approve then
    select * into s from public.app_settings where id = 1;
    -- Class days in the range become 'leave'. Days the student actually attended stay as they are.
    insert into public.attendance (student_id, day, status, source, marked_at, note, marked_by)
    select r.student_id, d::date, 'leave', 'manual', now(), left('Leave: ' || r.reason, 300), (select auth.uid())
      from generate_series(r.day_from, r.day_to, interval '1 day') d
     where extract(isodow from d)::int = any (s.att_days)
    on conflict (student_id, day) do update
      set status = 'leave', source = 'manual', note = excluded.note, marked_by = excluded.marked_by
      where public.attendance.status = 'absent';
    get diagnostics v_n = row_count;
  end if;

  perform public._notify(r.student_id, 'leave',
      case when p_approve then '✅ Leave approved' else '❌ Leave not approved' end,
      public._leave_days_text(r.day_from, r.day_to) || coalesce('. ' || nullif(btrim(p_note), ''), '.'), '/app', 'leave:' || r.id);
  perform public._audit(case when p_approve then 'leave.approve' else 'leave.reject' end, r.student_id,
      jsonb_build_object('from', r.day_from, 'to', r.day_to, 'reason', r.reason, 'note', nullif(btrim(p_note), ''), 'days', v_n));
end;
$$;

-- ---------------------------------------------------------------- schedules
create or replace function public.run_schedules()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s          public.app_settings;
  v_now      timestamp := public.pk_now();
  v_today    date := v_now::date;
  v_workday  boolean;
  v_start    time;
  v_end      time;
  v_last     timestamptz;
  r          record;
  v_present  int;
  v_total    int;
  v_absent   text[];
  v_stuck    text[];
  v_names    text[];
begin
  select * into s from public.app_settings where id = 1;
  if s.vapid_public_key is null then return; end if;

  v_workday := extract(isodow from v_today)::int = any (s.att_days);
  v_start := coalesce(s.att_start, time '09:00');
  v_end := coalesce(s.att_end, time '17:00');

  -- Two reminders (opening time, +10 min) to students who have no record today. Approved leave
  -- already has a 'leave' row, so it is skipped automatically.
  if s.att_lat is not null and v_workday and v_now::time >= v_start and v_now::time < v_start + interval '10 minutes'
     and public._claim_slot('attendance', v_today::text) then
    perform public._notify(p.id, 'attendance', '📍 Mark your attendance',
        'Attendance is open' || coalesce(' until ' || public._fmt_time(s.att_end), '') ||
        coalesce('. Mark by ' || public._fmt_time(s.att_late_after) || ' to be on time', '') || '.', '/app', 'attendance')
      from public.profiles p
     where p.role = 'student' and p.is_active
       and not exists (select 1 from public.attendance a where a.student_id = p.id and a.day = v_today);
  end if;
  if s.att_lat is not null and v_workday and v_now::time >= v_start + interval '10 minutes'
     and v_now::time < coalesce(s.att_late_after, v_start + interval '30 minutes')
     and public._claim_slot('attendance2', v_today::text) then
    perform public._notify(p.id, 'attendance', '⏰ You have not marked attendance yet',
        coalesce('After ' || public._fmt_time(s.att_late_after) || ' it counts as late. ', '') || 'Open the app at the center and tap Mark attendance.',
        '/app', 'attendance')
      from public.profiles p
     where p.role = 'student' and p.is_active
       and not exists (select 1 from public.attendance a where a.student_id = p.id and a.day = v_today);
  end if;

  -- When the window closes, everyone without a record is stored as absent (explicit data for reports).
  if s.att_lat is not null and s.att_end is not null and v_workday and public._due(s.att_end)
     and public._claim_slot('close', v_today::text) then
    insert into public.attendance (student_id, day, status, source, marked_at, note)
    select p.id, v_today, 'absent', 'manual', now(), 'Not marked'
      from public.profiles p
     where p.role = 'student' and p.is_active
       and (p.created_at at time zone 'Asia/Karachi')::date <= v_today
       and (s.att_since is null or s.att_since <= v_today)
    on conflict (student_id, day) do nothing;
  end if;

  if public._due(time '20:00') and public._claim_slot('streak', v_today::text) then
    for r in
      with act as (
        select student_id, (updated_at at time zone 'Asia/Karachi')::date as d from public.task_progress
        union
        select student_id, day from public.outreach_logs
      ),
      runs as (
        select student_id, d, d - (row_number() over (partition by student_id order by d))::int as grp
          from act where d < v_today
      )
      select p.id, count(*)::int as n
        from public.profiles p join runs on runs.student_id = p.id
       where p.role = 'student' and p.is_active
         and not exists (select 1 from act where act.student_id = p.id and act.d = v_today)
         and runs.grp = (select r2.grp from runs r2 where r2.student_id = p.id and r2.d = v_today - 1)
       group by p.id
    loop
      perform public._notify(r.id, 'streak', '🔥 Your ' || r.n || '-day streak ends tonight',
        'Tick one task or log your outreach before midnight to keep it alive.', '/app', 'streak');
    end loop;
  end if;

  if v_now::time between time '08:00' and time '22:00'
     and public._claim_slot('submissions', to_char(v_now, 'YYYY-MM-DD HH24')) then
    select max(ran_at) into v_last from public.schedule_log
     where job = 'submissions' and slot <> to_char(v_now, 'YYYY-MM-DD HH24');
    select count(*)::int, array_agg(distinct p.full_name) into v_total, v_names
      from public.task_progress t join public.profiles p on p.id = t.student_id
     where t.status = 'submitted' and t.updated_at > coalesce(v_last, now() - interval '1 hour');
    if v_total > 0 then
      select count(*)::int into v_present from public.task_progress where status = 'submitted';
      perform public._notify(x, 'submissions',
          '📥 ' || v_total || ' new submission' || case when v_total > 1 then 's' else '' end || ' to review',
          'From ' || public._names(v_names, 3) || '. ' || v_present || ' waiting in total.', '/admin/review', 'submissions')
        from public._staff_with('review') x;
    end if;
  end if;

  if v_workday and public._due(v_end + interval '15 minutes') and public._claim_slot('summary', v_today::text) then
    select count(*) filter (where a.status in ('present', 'late'))::int, count(*)::int,
           array_agg(p.full_name order by p.full_name) filter (where a.status is null or a.status = 'absent')
      into v_present, v_total, v_absent
      from public.profiles p left join public.attendance a on a.student_id = p.id and a.day = v_today
     where p.role = 'student' and p.is_active;
    select array_agg(p.full_name order by p.full_name) into v_stuck
      from public.profiles p
     where p.role = 'student' and p.is_active and p.created_at < now() - interval '3 days'
       and coalesce(greatest(
             (select max(t.updated_at) from public.task_progress t where t.student_id = p.id),
             (select max(o.updated_at) from public.outreach_logs o where o.student_id = p.id)
           ), '-infinity'::timestamptz) < now() - interval '3 days';
    if v_total > 0 then
      perform public._notify(x, 'summary', '📋 Today: ' || v_present || '/' || v_total || ' present',
          case when s.att_lat is not null then 'Absent: ' || public._names(v_absent) || '. ' else '' end ||
          'Stuck 3+ days: ' || public._names(v_stuck) || '.', '/admin/attendance', 'summary')
        from public._staff_with('attendance') x;
    end if;
  end if;

  if exists (select 1 from public.notification_queue where sent_at is null and created_at < now() - interval '2 minutes') then
    perform public._kick_push();
  end if;
  delete from public.notification_queue where created_at < now() - interval '14 days';
  delete from public.schedule_log where ran_at < now() - interval '30 days';
  if extract(hour from v_now) = 3 and extract(minute from v_now) < 5 then perform public._audit_trim(); end if;
end;
$$;

-- ---------------------------------------------------------------- grants
revoke all on function public._staff_can_see(uuid) from public, anon;
revoke all on function public._staff_for(text, uuid) from public, anon, authenticated;
revoke all on function public._leave_days_text(date, date) from public, anon;
revoke all on function public.late_comers(date) from public, anon;
revoke all on function public.request_leave(date, date, text) from public, anon;
revoke all on function public.cancel_leave(bigint) from public, anon;
revoke all on function public.decide_leave(bigint, boolean, text) from public, anon;
grant execute on function public._staff_can_see(uuid) to authenticated;
grant execute on function public.late_comers(date) to authenticated;
grant execute on function public.request_leave(date, date, text) to authenticated;
grant execute on function public.cancel_leave(bigint) to authenticated;
grant execute on function public.decide_leave(bigint, boolean, text) to authenticated;
revoke all on function public.run_schedules() from public, anon, authenticated;

select att_days, att_start, att_end, att_late_after from public.app_settings;
