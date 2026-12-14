-- =====================================================================
-- Incubation LMS — item 25: attendance time-out (check-out).
-- Students who marked attendance today tap "Time out" when they leave; the server checks the GPS fix against the
-- center radius with the same accuracy rule as mark-in (only on class days, only after mark-in, once a day) and
-- stores left_at, distance and accuracy on the attendance row. No location history is kept (only the distance).
-- Timing out before the student's end time (batch end, or the personal leave time from custom timings) is a
-- "left early"; 4+ in a calendar month = "Leaves early" (like Late comer). ~15 min before the end time a reminder
-- push goes to students who have not timed out; 30 min after the end time the row is stamped "No time-out"
-- (never absent). Trainers with "manage attendance" in that batch set / change / clear the time-out with a note
-- (audited). Reports get hours, early leaves and missing time-outs.
-- Paste into Supabase → SQL Editor → Run. Safe to re-run.
-- =====================================================================

alter table public.attendance add column if not exists left_at timestamptz;
alter table public.attendance add column if not exists out_source text;
alter table public.attendance add column if not exists out_distance_m int;
alter table public.attendance add column if not exists out_accuracy_m int;
alter table public.attendance add column if not exists out_note text;
alter table public.attendance add column if not exists out_by uuid references public.profiles (id) on delete set null;
alter table public.attendance add column if not exists left_early boolean not null default false;
alter table public.attendance drop constraint if exists attendance_out_check;
alter table public.attendance add constraint attendance_out_check check (
  (out_source is null or out_source in ('gps', 'manual', 'none'))
  and (out_note is null or char_length(out_note) <= 300)
  and ((out_source = 'none') = (out_source is not null and left_at is null))
  and (left_at is null or out_source in ('gps', 'manual')));
create index if not exists attendance_out_by_idx on public.attendance (out_by);
grant select (left_at, out_source, out_distance_m, out_accuracy_m, out_note, out_by, left_early) on public.attendance to authenticated;

-- A day's end time for a student: their personal leave time, else the batch end. null = no end time.
create or replace function public._end_time(p_student uuid, p_day date)
returns time
language sql
stable
security definer
set search_path = ''
as $$
  select case when t.class_day then coalesce(t.leave_at, b.att_end) end
    from public._timing(p_student, p_day) t
    left join public.profiles p on p.id = p_student
    left join public.batch_schedules b on b.batch = p.batch
$$;
revoke all on function public._end_time(uuid, date) from public, anon, authenticated;

-- Minutes between GPS mark-in and time-out (null when either is unknown).
create or replace function public._att_minutes(a public.attendance)
returns int
language sql
immutable
set search_path = ''
as $$
  select case when a.source = 'gps' and a.left_at is not null and a.left_at > a.marked_at
              then (extract(epoch from a.left_at - a.marked_at) / 60)::int end
$$;

create or replace function public._fmt_ts(p timestamptz)
returns text
language sql
stable
set search_path = ''
as $$ select to_char(p at time zone 'Asia/Karachi', 'FMHH12:MI AM') $$;

-- ---------------------------------------------------------------- student: time out
create or replace function public.time_out(p_lat double precision, p_lng double precision, p_accuracy double precision)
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
  v_end  time;
  t      record;
begin
  perform public._rate_limit('time_out', 12, interval '10 minutes');
  select * into me from public.profiles where id = (select auth.uid());
  if me.id is null or not me.is_active then raise exception 'Your account is not active.'; end if;
  if me.role <> 'student' then raise exception 'Only students time out.'; end if;
  select * into s from public.app_settings where id = 1;
  if s.att_lat is null then raise exception 'Attendance is not set up yet. Ask your trainer to set the location.'; end if;
  select * into t from public._timing(me.id, v_day);
  if not coalesce(t.class_day, false) then
    raise exception 'There is no class today (%), so there is nothing to time out of.', to_char(v_day, 'FMDay');
  end if;

  select * into v_row from public.attendance where student_id = me.id and day = v_day for update;
  if v_row.student_id is null then raise exception 'Time out opens after you mark attendance.'; end if;
  if v_row.status = 'leave' then raise exception 'You are on approved leave today.'; end if;
  if v_row.status = 'absent' then raise exception 'Today is recorded as absent. Ask your trainer if this is wrong.'; end if;
  if v_row.left_at is not null then raise exception 'Already timed out at %.', public._fmt_ts(v_row.left_at); end if;
  v_end := public._end_time(me.id, v_day);
  if v_row.out_source = 'none' or (v_end is not null and v_now > v_day + v_end + interval '30 minutes') then
    raise exception 'Time out closed at % today. Ask your trainer to add your time out.', public._fmt_time(v_end + interval '30 minutes');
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
    raise exception 'You are % m away from %. Time out at the center (within % m) before you leave.',
      round(v_dist), coalesce(nullif(s.att_place, ''), 'the center'), s.att_radius_m;
  end if;

  update public.attendance
     set left_at = now(), out_source = 'gps', out_distance_m = round(v_dist), out_accuracy_m = round(p_accuracy),
         out_note = null, out_by = null, left_early = v_end is not null and v_now::time < v_end
   where student_id = me.id and day = v_day
  returning * into v_row;
  return jsonb_build_object('day', v_row.day, 'left_at', v_row.left_at, 'left_early', v_row.left_early,
                            'out_distance_m', v_row.out_distance_m, 'out_accuracy_m', v_row.out_accuracy_m,
                            'end_time', v_end, 'minutes', public._att_minutes(v_row));
end;
$$;
revoke all on function public.time_out(double precision, double precision, double precision) from public, anon;
grant execute on function public.time_out(double precision, double precision, double precision) to authenticated;

-- ---------------------------------------------------------------- trainer: set / change / clear the time-out
create or replace function public.admin_set_time_out(p_student uuid, p_day date, p_time time, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare old public.attendance; v_end time; v_at timestamptz;
begin
  perform public._rate_limit('admin_set_attendance', 600, interval '1 hour');
  if not public.has_perm('attendance') then raise exception 'You do not have permission to manage attendance.'; end if;
  if not public._staff_can_see(p_student) then raise exception 'Student not found.'; end if;
  if p_day > public.pk_today() then raise exception 'A time out cannot be set for a future day.'; end if;
  select * into old from public.attendance where student_id = p_student and day = p_day for update;
  if old.student_id is null or old.status not in ('present', 'late') then
    raise exception 'Mark the student present or late for this day first.';
  end if;
  if p_time is null then
    update public.attendance set left_at = null, out_source = null, out_distance_m = null, out_accuracy_m = null,
           out_note = null, out_by = null, left_early = false
     where student_id = p_student and day = p_day;
  else
    v_at := (p_day + p_time) at time zone 'Asia/Karachi';
    if old.source = 'gps' and v_at <= old.marked_at then
      raise exception 'The time out must be after the mark-in time (%).', public._fmt_ts(old.marked_at);
    end if;
    if v_at > now() then raise exception 'The time out cannot be in the future.'; end if;
    v_end := public._end_time(p_student, p_day);
    update public.attendance set left_at = v_at, out_source = 'manual', out_distance_m = null, out_accuracy_m = null,
           out_note = nullif(btrim(p_note), ''), out_by = (select auth.uid()), left_early = v_end is not null and p_time < v_end
     where student_id = p_student and day = p_day;
  end if;
  perform public._audit('attendance.time_out', p_student, jsonb_build_object('day', p_day,
    'from', case when old.left_at is not null then public._fmt_ts(old.left_at) when old.out_source = 'none' then 'no time-out' end,
    'to', case when p_time is not null then public._fmt_time(p_time) end, 'note', nullif(btrim(p_note), '')));
end;
$$;
revoke all on function public.admin_set_time_out(uuid, date, time, text) from public, anon;
grant execute on function public.admin_set_time_out(uuid, date, time, text) to authenticated;

-- Changing a day to absent / leave also drops its time-out.
create or replace function public.admin_set_attendance(p_student uuid, p_day date, p_status text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare old public.attendance;
begin
  perform public._rate_limit('admin_set_attendance', 600, interval '1 hour');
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
      set status = excluded.status, source = 'manual', note = excluded.note, marked_by = excluded.marked_by,
          left_at = case when excluded.status in ('present', 'late') then public.attendance.left_at end,
          out_source = case when excluded.status in ('present', 'late') then public.attendance.out_source end,
          out_distance_m = case when excluded.status in ('present', 'late') then public.attendance.out_distance_m end,
          out_accuracy_m = case when excluded.status in ('present', 'late') then public.attendance.out_accuracy_m end,
          out_note = case when excluded.status in ('present', 'late') then public.attendance.out_note end,
          out_by = case when excluded.status in ('present', 'late') then public.attendance.out_by end,
          left_early = excluded.status in ('present', 'late') and public.attendance.left_early;
  end if;
  perform public._audit('attendance.set', p_student,
    jsonb_build_object('day', p_day, 'from', old.status, 'to', p_status, 'note', nullif(btrim(p_note), '')));
end;
$$;

-- ---------------------------------------------------------------- every 5 minutes: reminder + "No time-out"
create or replace function public.time_out_tick()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamp := public.pk_now();
  v_today date := v_now::date;
  r record;
  n int := 0;
begin
  for r in
    select a.student_id, a.day, public._end_time(a.student_id, a.day) as end_at
      from public.attendance a join public.profiles p on p.id = a.student_id
     where a.day between v_today - 1 and v_today and a.status in ('present', 'late')
       and a.left_at is null and a.out_source is null and p.role = 'student'
  loop
    continue when r.end_at is null and r.day = v_today;
    if r.end_at is null or v_now >= r.day + r.end_at + interval '30 minutes' then
      update public.attendance set out_source = 'none', left_early = false
       where student_id = r.student_id and day = r.day and left_at is null and out_source is null;
      n := n + 1;
    elsif v_now >= r.day + r.end_at - interval '15 minutes' and v_now < r.day + r.end_at + interval '15 minutes'
          and public._claim_slot('timeout:' || r.student_id, r.day::text) then
      perform public._notify(r.student_id, 'attendance', 'Time out before you leave',
        'Class ends at ' || public._fmt_time(r.end_at) || '. Tap Time out in the app while you are still at the center.', '/app', 'timeout');
    end if;
  end loop;
  return n;
end;
$$;
revoke all on function public.time_out_tick() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'incubation-lms-timeout') then perform cron.unschedule('incubation-lms-timeout'); end if;
    perform cron.schedule('incubation-lms-timeout', '*/5 * * * *', 'select public.time_out_tick()');
  end if;
end $$;

-- ---------------------------------------------------------------- "Leaves early": 4+ early leaves this month
create or replace function public.early_leavers(p_month date default null)
returns table (student_id uuid, full_name text, batch text, early integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me      public.profiles;
  v_from  date := date_trunc('month', coalesce(p_month, public.pk_today()))::date;
  v_ids   uuid[] := public._my_student_ids();
begin
  select * into me from public.profiles where id = (select auth.uid());
  if me.id is null or not me.is_active then return; end if;
  return query
    select p.id, p.full_name, p.batch, count(*)::int
      from public.attendance a join public.profiles p on p.id = a.student_id
     where a.left_early and a.day >= v_from and a.day < (v_from + interval '1 month')::date
       and p.role = 'student' and p.is_active
       and case when me.role = 'student' then p.batch is not distinct from me.batch
                else p.id = any (v_ids) end
     group by p.id, p.full_name, p.batch
    having count(*) >= 4
     order by count(*) desc, p.full_name;
end;
$$;
revoke all on function public.early_leavers(date) from public, anon;
grant execute on function public.early_leavers(date) to authenticated;

-- ---------------------------------------------------------------- reports
drop function if exists public.report_summary(date, date);
create function public.report_summary(p_from date, p_to date)
returns table (id uuid, tasks_done integer, reviews_ok integer, reviews_changes integer, att_present integer, att_late integer,
               att_absent integer, att_leave integer, leave_requests integer, touches integer, replies integer, calls integer,
               clients integer, outreach_days integer, ai_approve integer, ai_changes integer, placed_level integer,
               att_minutes integer, early_leaves integer, no_time_out integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[] := public._my_student_ids();
  v_from_ts timestamptz := (p_from::timestamp at time zone 'Asia/Karachi');
  v_to_ts timestamptz := ((p_to + 1)::timestamp at time zone 'Asia/Karachi');
begin
  if not public.is_admin() then raise exception 'Only trainers can view reports.'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 366 then
    raise exception 'Pick a period of one year or less.';
  end if;
  perform public._rate_limit('report', 300, interval '1 hour');
  return query
  select p.id,
         coalesce(tp.done, 0), coalesce(tp.ok, 0), coalesce(tp.changes, 0),
         st.present, st.late, st.absent, st.leave,
         coalesce(lr.n, 0),
         coalesce(ol.touches, 0), coalesce(ol.replies, 0), coalesce(ol.calls, 0), coalesce(ol.clients, 0), coalesce(ol.days, 0),
         coalesce(ai.ok, 0), coalesce(ai.changes, 0),
         (select pl.level_no from public.placements pl where pl.student_id = p.id order by pl.created_at desc limit 1),
         coalesce(tm.minutes, 0), coalesce(tm.early, 0), coalesce(tm.no_out, 0)
    from public.profiles p
    cross join lateral public._att_stats(p.id, (p.created_at at time zone 'Asia/Karachi')::date, p_from, p_to) st
    left join lateral (
      select (count(*) filter (where t.status in ('done', 'approved') and t.source is null and t.updated_at >= v_from_ts and t.updated_at < v_to_ts))::int as done,
             (count(*) filter (where t.status = 'approved' and t.reviewed_at >= v_from_ts and t.reviewed_at < v_to_ts))::int as ok,
             (count(*) filter (where t.status = 'changes_requested' and t.reviewed_at >= v_from_ts and t.reviewed_at < v_to_ts))::int as changes
        from public.task_progress t where t.student_id = p.id
    ) tp on true
    left join lateral (
      select count(*)::int as n from public.leave_requests l
       where l.student_id = p.id and l.day_from <= p_to and l.day_to >= p_from and l.status <> 'cancelled'
    ) lr on true
    left join lateral (
      select sum(o.linkedin_requests + o.linkedin_dms + o.social_dms + o.emails + o.followups + o.proposals)::int as touches,
             sum(o.replies)::int as replies, sum(o.calls)::int as calls, sum(o.clients)::int as clients, count(*)::int as days
        from public.outreach_logs o where o.student_id = p.id and o.day between p_from and p_to
    ) ol on true
    left join lateral (
      select (count(*) filter (where r.decision = 'approve'))::int as ok,
             (count(*) filter (where r.decision = 'changes'))::int as changes
        from public.ai_reviews r
       where r.student_id = p.id and r.status = 'done' and r.created_at >= v_from_ts and r.created_at < v_to_ts
    ) ai on true
    left join lateral (
      select sum(public._att_minutes(a))::int as minutes, (count(*) filter (where a.left_early))::int as early,
             (count(*) filter (where a.out_source = 'none'))::int as no_out
        from public.attendance a where a.student_id = p.id and a.day between p_from and p_to and a.status in ('present', 'late')
    ) tm on true
   where p.role = 'student' and p.id = any (v_ids);
end;
$$;
revoke all on function public.report_summary(date, date) from public, anon;
grant execute on function public.report_summary(date, date) to authenticated;

-- Student report: the same as before plus "times" (in, out, minutes, early, no time-out per day).
create or replace function public.report_student(p_student uuid, p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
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
    'times', coalesce((
      select jsonb_agg(jsonb_build_object('day', a.day, 'in', case when a.source = 'gps' then a.marked_at end, 'out', a.left_at,
                                          'minutes', public._att_minutes(a), 'early', a.left_early, 'no_out', a.out_source = 'none')
                       order by a.day)
        from public.attendance a where a.student_id = p_student and a.day between p_from and p_to
         and a.status in ('present', 'late')), '[]'),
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
$$;

notify pgrst, 'reload schema';
