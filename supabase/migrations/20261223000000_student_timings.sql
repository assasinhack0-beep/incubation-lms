-- =====================================================================
-- Incubation LMS — item 16: custom timings per student.
-- Some students come late or leave early (college), with permission. A trainer with "manage attendance"
-- (for that student's batch) sets a personal schedule: per class weekday an arrival time, a late-after time
-- and a leave time, an optional date range (e.g. this semester) and a reason. While it applies, the server
-- check, late status, both reminders (moved to the student's own arrival time) and auto-absent at closing
-- use it; late comers, reports and the student watch count the stored statuses, so they follow. Outside
-- the date range, or on a class day with no personal row, the batch timing applies again.
-- Leave time is informational (there is no check-out). Every change is in the audit log.
-- Paste into Supabase → SQL Editor → Run. Safe to re-run.
-- =====================================================================

create table if not exists public.student_schedules (
  student_id  uuid primary key references public.profiles (id) on delete cascade,
  valid_from  date,
  valid_to    date,
  reason      text not null check (char_length(btrim(reason)) between 3 and 300),
  updated_at  timestamptz not null default now(),
  updated_by  uuid references public.profiles (id) on delete set null,
  check (valid_from is null or valid_to is null or valid_from <= valid_to)
);
create index if not exists student_schedules_by_idx on public.student_schedules (updated_by);

create table if not exists public.student_schedule_days (
  student_id  uuid not null references public.student_schedules (student_id) on delete cascade,
  dow         int not null check (dow between 1 and 7),
  arrive      time not null,
  late_after  time not null,
  leave_at    time,
  primary key (student_id, dow),
  check (late_after >= arrive),
  check (leave_at is null or leave_at > arrive)
);

alter table public.student_schedules enable row level security;
alter table public.student_schedule_days enable row level security;
revoke all on public.student_schedules, public.student_schedule_days from anon, authenticated;
grant select on public.student_schedules, public.student_schedule_days to authenticated;
-- Read: the student themself, and staff who look after them. Writes only through the functions below.
drop policy if exists "timings: own or staff read" on public.student_schedules;
create policy "timings: own or staff read" on public.student_schedules for select to authenticated
  using (student_id = (select auth.uid()) or (select public._staff_can_see(student_id)));
drop policy if exists "timing days: own or staff read" on public.student_schedule_days;
create policy "timing days: own or staff read" on public.student_schedule_days for select to authenticated
  using (student_id = (select auth.uid()) or (select public._staff_can_see(student_id)));

-- ---------------------------------------------------------------- the one place that decides a day's times
-- Times that apply to a student on a day. class_day comes from the batch (a personal timing never adds days).
-- With a personal row: marking opens at the earlier of the batch start and the arrival time, is late after the
-- personal late-after time and closes at the batch closing time (or the late-after time if that is later);
-- the reminders move to the arrival time (second one as many minutes later as the batch's second reminder).
create or replace function public._timing(p_student uuid, p_day date)
returns table (class_day boolean, custom boolean, att_start time, att_late_after time, att_end time,
               leave_at time, remind_1 time, remind_2 time)
language sql
stable
security definer
set search_path = ''
as $$
  with b as (
    select bs.* from public.profiles p join public.batch_schedules bs on bs.batch = p.batch where p.id = p_student
  ), c as (
    select d.* from public.student_schedules ss
      join public.student_schedule_days d on d.student_id = ss.student_id and d.dow = extract(isodow from p_day)::int
     where ss.student_id = p_student
       and (ss.valid_from is null or p_day >= ss.valid_from) and (ss.valid_to is null or p_day <= ss.valid_to)
  )
  select coalesce(extract(isodow from p_day)::int = any (b.att_days), false),
         c.student_id is not null and coalesce(extract(isodow from p_day)::int = any (b.att_days), false),
         case when c.student_id is null then b.att_start else least(coalesce(b.att_start, c.arrive), c.arrive) end,
         coalesce(c.late_after, b.att_late_after),
         case when c.student_id is null or b.att_end is null then b.att_end else greatest(b.att_end, c.late_after) end,
         c.leave_at,
         case when c.student_id is null then b.remind_1 when b.remind_1 is null then null else c.arrive end,
         case when c.student_id is null then b.remind_2 when b.remind_2 is null then null
              else c.arrive + case when b.remind_2 > b.remind_1 then b.remind_2 - b.remind_1 else interval '10 minutes' end end
    from (select 1) one
    left join b on true
    left join c on true
$$;

create or replace function public._custom_today(p_student uuid, p_day date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select coalesce((select t.custom from public._timing(p_student, p_day) t), false) $$;

-- "Mon–Thu 4:30 PM (late after 4:45 PM), leaves 8:00 PM" for audit and the student's push.
create or replace function public._timing_text(p_student uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select string_agg(
           (select string_agg(left(to_char(date '2024-01-01' + (x - 1), 'Dy'), 3), ', ' order by x) from unnest(g.dows) x)
           || ' ' || public._fmt_time(g.arrive) || ' (late after ' || public._fmt_time(g.late_after) || ')'
           || coalesce(', leaves ' || public._fmt_time(g.leave_at), ''), '; ')
    from (select array_agg(dow order by dow) dows, arrive, late_after, leave_at
            from public.student_schedule_days where student_id = p_student
           group by arrive, late_after, leave_at order by min(dow)) g
$$;

-- ---------------------------------------------------------------- set / remove (trainer)
-- p_days: [{"dow":1,"arrive":"16:30","late_after":"16:45","leave":"20:00"}, …] (leave optional).
create or replace function public.set_student_timing(p_student uuid, p_days jsonb, p_from date default null,
                                                    p_to date default null, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  st   public.profiles;
  b    public.batch_schedules;
  d    jsonb;
  v_dow int; v_arrive time; v_late time; v_leave time;
  v_seen int[] := '{}';
begin
  perform public._rate_limit('set_student_timing', 100, interval '1 hour');
  if not public.has_perm('attendance') then raise exception 'You do not have permission to manage attendance.'; end if;
  select * into st from public.profiles where id = p_student;
  if st.id is null or st.role <> 'student' or not public._staff_can_see(p_student) then raise exception 'Student not found.'; end if;
  select * into b from public.batch_schedules where batch = st.batch;
  if b.batch is null then raise exception 'Put the student in a batch (Boys or Girls) first.'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'Write a short reason (for example: college classes until 3 PM).'; end if;
  if p_from is not null and p_to is not null and p_to < p_from then raise exception 'The end date must be on or after the start date.'; end if;
  if p_from is not null and p_to is not null and p_to - p_from > 366 then raise exception 'Pick a period of one year or less.'; end if;
  if p_to is not null and p_to < public.pk_today() then raise exception 'The end date is in the past.'; end if;
  if jsonb_typeof(p_days) <> 'array' or jsonb_array_length(p_days) = 0 then raise exception 'Pick at least one class day.'; end if;

  for d in select * from jsonb_array_elements(p_days) loop
    v_dow := (d->>'dow')::int;
    v_arrive := nullif(d->>'arrive', '')::time;
    v_late := coalesce(nullif(d->>'late_after', '')::time, v_arrive);
    v_leave := nullif(d->>'leave', '')::time;
    if v_dow is null or not (v_dow = any (b.att_days)) then
      raise exception 'Pick only class days of the % batch.', case b.batch when 'boys' then 'Boys' else 'Girls' end;
    end if;
    if v_dow = any (v_seen) then raise exception 'Each day can be set once.'; end if;
    v_seen := v_seen || v_dow;
    if v_arrive is null then raise exception 'Set an arrival time for every picked day.'; end if;
    if v_late < v_arrive then raise exception 'Late after must be the same as or later than the arrival time.'; end if;
    if b.att_end is not null and v_late > b.att_end then
      raise exception 'Late after must be before the batch closes at %.', public._fmt_time(b.att_end);
    end if;
    if v_leave is not null and v_leave <= v_arrive then raise exception 'Leave time must be after the arrival time.'; end if;
  end loop;

  insert into public.student_schedules as x (student_id, valid_from, valid_to, reason, updated_at, updated_by)
  values (p_student, p_from, p_to, left(btrim(p_reason), 300), now(), (select auth.uid()))
  on conflict (student_id) do update
    set valid_from = excluded.valid_from, valid_to = excluded.valid_to, reason = excluded.reason,
        updated_at = now(), updated_by = excluded.updated_by;
  delete from public.student_schedule_days where student_id = p_student;
  insert into public.student_schedule_days (student_id, dow, arrive, late_after, leave_at)
  select p_student, (e->>'dow')::int, (e->>'arrive')::time,
         coalesce(nullif(e->>'late_after', '')::time, (e->>'arrive')::time), nullif(e->>'leave', '')::time
    from jsonb_array_elements(p_days) e;

  perform public._audit('attendance.timing', p_student, jsonb_build_object(
      'timing', public._timing_text(p_student), 'from', p_from, 'to', p_to, 'reason', left(btrim(p_reason), 300)));
  perform public._notify(p_student, 'attendance', 'Your class timing',
      'Your trainer set your own timing: ' || public._timing_text(p_student) ||
      coalesce(', from ' || to_char(p_from, 'FMDD Mon'), '') || coalesce(' until ' || to_char(p_to, 'FMDD Mon'), '') || '.',
      '/app', 'timing');
end;
$$;

create or replace function public.clear_student_timing(p_student uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_text text;
begin
  perform public._rate_limit('set_student_timing', 100, interval '1 hour');
  if not public.has_perm('attendance') then raise exception 'You do not have permission to manage attendance.'; end if;
  if not public._staff_can_see(p_student) then raise exception 'Student not found.'; end if;
  v_text := public._timing_text(p_student);
  delete from public.student_schedules where student_id = p_student;
  if not found then return; end if;
  perform public._audit('attendance.timing_removed', p_student, jsonb_build_object('was', v_text));
  perform public._notify(p_student, 'attendance', 'Your class timing',
      'Your own timing was removed; your batch timing applies again.', '/app', 'timing');
end;
$$;

-- ---------------------------------------------------------------- app_config: a student's times are today's times
create or replace function public.app_config()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select p.id, p.role, p.batch from public.profiles p where p.id = (select auth.uid())),
  mine as (select b.* from public.batch_schedules b, me where me.role = 'student' and b.batch = me.batch),
  t as (select x.* from me cross join lateral public._timing(me.id, public.pk_today()) x where me.role = 'student')
  select jsonb_build_object(
    'att_configured', s.att_lat is not null,
    'att_place', s.att_place,
    'att_radius_m', s.att_radius_m,
    'att_start', (select to_char(att_start, 'HH24:MI') from t),
    'att_end', (select to_char(att_end, 'HH24:MI') from t),
    'att_late_after', (select to_char(att_late_after, 'HH24:MI') from t),
    'att_days', coalesce((select to_jsonb(att_days) from mine), '[]'::jsonb),
    'schedules', coalesce((
      select jsonb_object_agg(b.batch, public._sched_json(b))
        from public.batch_schedules b, me
       where (me.role = 'student' and b.batch = me.batch)
          or (me.role <> 'student' and b.batch = any (public._my_batches()))), '{}'::jsonb),
    -- Item 16: the student's own timing, if any (whole week), and whether it applies today.
    'my_timing', (
      select jsonb_build_object('today', coalesce((select custom from t), false), 'valid_from', ss.valid_from, 'valid_to', ss.valid_to,
               'leave_at', (select to_char(leave_at, 'HH24:MI') from t),
               'days', (select jsonb_agg(jsonb_build_object('dow', d.dow, 'arrive', to_char(d.arrive, 'HH24:MI'),
                         'late_after', to_char(d.late_after, 'HH24:MI'), 'leave', to_char(d.leave_at, 'HH24:MI')) order by d.dow)
                          from public.student_schedule_days d where d.student_id = ss.student_id))
        from public.student_schedules ss, me where ss.student_id = me.id and me.role = 'student'),
    'att_since', s.att_since,
    'vapid_public_key', s.vapid_public_key,
    'today', public.pk_today()
  )
  from public.app_settings s
  where s.id = 1 and (select auth.uid()) is not null;
$$;

-- ---------------------------------------------------------------- marking: today's times decide
create or replace function public.mark_attendance(p_lat double precision, p_lng double precision, p_accuracy double precision)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me     public.profiles;
  s      public.app_settings;
  b      public.batch_schedules;
  v_now  timestamp := public.pk_now();
  v_day  date := v_now::date;
  v_dist double precision;
  v_row  public.attendance;
  t      record;
begin
  perform public._rate_limit('mark_attendance', 12, interval '10 minutes');
  select * into me from public.profiles where id = (select auth.uid());
  if me.id is null or not me.is_active then raise exception 'Your account is not active.'; end if;
  if me.role <> 'student' then raise exception 'Only students mark attendance.'; end if;

  select * into s from public.app_settings where id = 1;
  if s.att_lat is null then raise exception 'Attendance is not set up yet. Ask your trainer to set the location.'; end if;
  select * into b from public.batch_schedules where batch = me.batch;
  if b.batch is null then raise exception 'You are not in a batch yet. Ask your trainer to add you to Boys or Girls.'; end if;
  -- Today's times: the batch's, or the student's approved personal timing (item 16).
  select * into t from public._timing(me.id, v_day);
  if not t.class_day then
    raise exception 'There is no class today (%), so attendance is closed.', to_char(v_day, 'FMDay');
  end if;
  if t.att_start is not null and v_now::time < t.att_start then
    if t.custom then raise exception 'Your attendance opens at % (your approved timing).', public._fmt_time(t.att_start); end if;
    raise exception 'Attendance opens at %.', public._fmt_time(t.att_start);
  end if;
  if t.att_end is not null and v_now::time > t.att_end then
    raise exception 'Attendance closed at % today.', public._fmt_time(t.att_end);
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
          case when t.att_late_after is not null and v_now::time > t.att_late_after then 'late' else 'present' end,
          'gps', now(), round(v_dist), round(p_accuracy))
  returning * into v_row;

  return jsonb_build_object('day', v_row.day, 'status', v_row.status, 'marked_at', v_row.marked_at,
                            'distance_m', v_row.distance_m, 'accuracy_m', v_row.accuracy_m);
end;
$$;

-- ---------------------------------------------------------------- reminders + auto-absent: personal timings too
create or replace function public.run_schedules()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s          public.app_settings;
  b          public.batch_schedules;
  v_now      timestamp := public.pk_now();
  v_today    date := v_now::date;
  v_last     timestamptz;
  v_label    text;
  r          record;
  v_present  int;
  v_total    int;
  v_absent   text[];
  v_stuck    text[];
  v_names    text[];
begin
  select * into s from public.app_settings where id = 1;
  if s.vapid_public_key is null then return; end if;

  for b in select * from public.batch_schedules order by batch loop
    continue when not (extract(isodow from v_today)::int = any (b.att_days));
    v_label := case b.batch when 'boys' then 'Boys' else 'Girls' end;

    -- Two reminders to students of this batch with no record today (approved leave already has a row).
    if s.att_lat is not null and b.remind_1 is not null
       and v_now::time >= b.remind_1 and v_now::time < b.remind_1 + interval '10 minutes'
       and public._claim_slot('attendance:' || b.batch, v_today::text) then
      perform public._notify(p.id, 'attendance', '📍 Mark your attendance',
          'Attendance is open' || coalesce(' until ' || public._fmt_time(b.att_end), '') ||
          coalesce('. Mark by ' || public._fmt_time(b.att_late_after) || ' to be on time', '') || '.', '/app', 'attendance')
        from public.profiles p
       where p.role = 'student' and p.is_active and p.batch = b.batch
         and not public._custom_today(p.id, v_today)
         and not exists (select 1 from public.attendance a where a.student_id = p.id and a.day = v_today);
    end if;
    if s.att_lat is not null and b.remind_2 is not null
       and v_now::time >= b.remind_2 and v_now::time < b.remind_2 + interval '10 minutes'
       and public._claim_slot('attendance2:' || b.batch, v_today::text) then
      perform public._notify(p.id, 'attendance', '⏰ You have not marked attendance yet',
          case when b.att_late_after > v_now::time then 'After ' || public._fmt_time(b.att_late_after) || ' it counts as late. ' else '' end ||
          'Open the app at the center and tap Mark attendance.', '/app', 'attendance')
        from public.profiles p
       where p.role = 'student' and p.is_active and p.batch = b.batch
         and not public._custom_today(p.id, v_today)
         and not exists (select 1 from public.attendance a where a.student_id = p.id and a.day = v_today);
    end if;

    -- When this batch's window closes, everyone in it without a record is stored as absent.
    if s.att_lat is not null and b.att_end is not null and public._due(b.att_end)
       and public._claim_slot('close:' || b.batch, v_today::text) then
      insert into public.attendance (student_id, day, status, source, marked_at, note)
      select p.id, v_today, 'absent', 'manual', now(), 'Not marked'
        from public.profiles p
       where p.role = 'student' and p.is_active and p.batch = b.batch
         and not public._custom_today(p.id, v_today)
         and (p.created_at at time zone 'Asia/Karachi')::date <= v_today
         and (s.att_since is null or s.att_since <= v_today)
      on conflict (student_id, day) do nothing;
    end if;

    -- Daily summary 15 minutes after this batch closes, to trainers who look after it.
    if public._due(coalesce(b.att_end, time '17:00') + interval '15 minutes')
       and public._claim_slot('summary:' || b.batch, v_today::text) then
      for r in select x as id from public._staff_with('attendance') x loop
        select count(*) filter (where a.status in ('present', 'late'))::int, count(*)::int,
               array_agg(p.full_name order by p.full_name) filter (where a.status is null or a.status = 'absent')
          into v_present, v_total, v_absent
          from public.profiles p left join public.attendance a on a.student_id = p.id and a.day = v_today
         where p.role = 'student' and p.is_active and p.batch = b.batch and public._scope_ok(r.id, p.id);
        select array_agg(p.full_name order by p.full_name) into v_stuck
          from public.profiles p
         where p.role = 'student' and p.is_active and p.batch = b.batch and p.created_at < now() - interval '3 days'
           and public._scope_ok(r.id, p.id)
           and coalesce(greatest(
                 (select max(t.updated_at) from public.task_progress t where t.student_id = p.id and t.source is null),
                 (select max(o.updated_at) from public.outreach_logs o where o.student_id = p.id)
               ), '-infinity'::timestamptz) < now() - interval '3 days';
        if v_total > 0 then
          perform public._notify(r.id, 'summary', '📋 ' || v_label || ' today: ' || v_present || '/' || v_total || ' present',
              case when s.att_lat is not null then 'Absent: ' || public._names(v_absent) || '. ' else '' end ||
              'Stuck 3+ days: ' || public._names(v_stuck) || '.', '/admin/attendance', 'summary:' || b.batch);
        end if;
      end loop;
    end if;
  end loop;

  -- Students with an approved personal timing today: their own reminders (at their arrival time) and
  -- their own closing time. Each fires once per student per day (claimed slot).
  if s.att_lat is not null then
    for r in
      select p.id, t.*
        from public.student_schedules ss
        join public.profiles p on p.id = ss.student_id
        cross join lateral public._timing(p.id, v_today) t
       where p.role = 'student' and p.is_active and t.class_day and t.custom
    loop
      if r.remind_1 is not null and v_now::time >= r.remind_1 and v_now::time < r.remind_1 + interval '10 minutes'
         and not exists (select 1 from public.attendance a where a.student_id = r.id and a.day = v_today)
         and public._claim_slot('attendance:s:' || r.id, v_today::text) then
        perform public._notify(r.id, 'attendance', '📍 Mark your attendance',
            'Attendance is open' || coalesce(' until ' || public._fmt_time(r.att_end), '') ||
            coalesce('. Mark by ' || public._fmt_time(r.att_late_after) || ' to be on time (your timing)', '') || '.', '/app', 'attendance');
      end if;
      if r.remind_2 is not null and v_now::time >= r.remind_2 and v_now::time < r.remind_2 + interval '10 minutes'
         and not exists (select 1 from public.attendance a where a.student_id = r.id and a.day = v_today)
         and public._claim_slot('attendance2:s:' || r.id, v_today::text) then
        perform public._notify(r.id, 'attendance', '⏰ You have not marked attendance yet',
            case when r.att_late_after > v_now::time then 'After ' || public._fmt_time(r.att_late_after) || ' it counts as late. ' else '' end ||
            'Open the app at the center and tap Mark attendance.', '/app', 'attendance');
      end if;
      if r.att_end is not null and public._due(r.att_end) and public._claim_slot('close:s:' || r.id, v_today::text) then
        insert into public.attendance (student_id, day, status, source, marked_at, note)
        select p.id, v_today, 'absent', 'manual', now(), 'Not marked'
          from public.profiles p
         where p.id = r.id and (p.created_at at time zone 'Asia/Karachi')::date <= v_today
           and (s.att_since is null or s.att_since <= v_today)
        on conflict (student_id, day) do nothing;
      end if;
    end loop;
  end if;

  if public._due(time '20:00') and public._claim_slot('streak', v_today::text) then
    for r in
      with act as (
        select student_id, (updated_at at time zone 'Asia/Karachi')::date as d from public.task_progress where source is null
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

  -- Hourly digest of new submissions, per trainer: only students in their batches.
  if v_now::time between time '08:00' and time '22:00'
     and public._claim_slot('submissions', to_char(v_now, 'YYYY-MM-DD HH24')) then
    select max(ran_at) into v_last from public.schedule_log
     where job = 'submissions' and slot <> to_char(v_now, 'YYYY-MM-DD HH24');
    for r in select x as id from public._staff_with('review') x loop
      select count(*)::int, array_agg(distinct p.full_name) into v_total, v_names
        from public.task_progress t join public.profiles p on p.id = t.student_id
       where t.status = 'submitted' and t.updated_at > coalesce(v_last, now() - interval '1 hour')
         and public._scope_ok(r.id, t.student_id);
      if v_total > 0 then
        select count(*)::int into v_present from public.task_progress t
         where t.status = 'submitted' and public._scope_ok(r.id, t.student_id);
        perform public._notify(r.id, 'submissions',
            '📥 ' || v_total || ' new submission' || case when v_total > 1 then 's' else '' end || ' to review',
            'From ' || public._names(v_names, 3) || '. ' || v_present || ' waiting in total.', '/admin/review', 'submissions');
      end if;
    end loop;
  end if;

  if exists (select 1 from public.notification_queue where sent_at is null and created_at < now() - interval '2 minutes') then
    perform public._kick_push();
  end if;
  delete from public.notification_queue where created_at < now() - interval '14 days';
  delete from public.schedule_log where ran_at < now() - interval '30 days';
  if extract(hour from v_now) = 3 and extract(minute from v_now) < 5 then perform public._audit_trim(); end if;
end;
$$;

revoke all on function public._timing(uuid, date) from public, anon, authenticated;
revoke all on function public._custom_today(uuid, date) from public, anon, authenticated;
revoke all on function public._timing_text(uuid) from public, anon, authenticated;
revoke all on function public.run_schedules() from public, anon, authenticated;
revoke all on function public.set_student_timing(uuid, jsonb, date, date, text) from public, anon;
revoke all on function public.clear_student_timing(uuid) from public, anon;
grant execute on function public.set_student_timing(uuid, jsonb, date, date, text) to authenticated;
grant execute on function public.clear_student_timing(uuid) to authenticated;
