-- Item 27 (live fixes):
--  1) attendance accuracy limit decoupled from the center radius (below);
--  2) boot_data(): the first screen's data in one request instead of ~10 (end of file).
-- No Edge Function change.
--
-- 1) Attendance accuracy limit decoupled from the center radius.
-- Mark-in and time out used to refuse any reading less precise than the radius. With the radius at 50 m, laptops
-- (Wi-Fi location, ±55–69 m) were refused all day. Now a reading is accepted up to greatest(radius, 100) m of
-- uncertainty, and the distance must still be within the radius. All checks stay on the server.

create or replace function public._att_accuracy_max(p_radius int)
returns int
language sql
immutable
set search_path = ''
as $$ select greatest(coalesce(p_radius, 0), 100) $$;
grant execute on function public._att_accuracy_max(int) to authenticated;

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
  -- Item 27: the accuracy limit is not the radius (a 50 m radius refused every laptop at ±55–69 m all day).
  if p_accuracy is null or p_accuracy <= 0 or p_accuracy > public._att_accuracy_max(s.att_radius_m) then
    raise exception 'Your location is not accurate enough (±% m; it must be ±% m or better). On a phone, turn on precise location (GPS). On a laptop, Wi-Fi location is often too rough: use your phone, or move near a window, and try again.',
      coalesce(round(p_accuracy)::text, '?'), public._att_accuracy_max(s.att_radius_m);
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
  -- Item 27: the accuracy limit is not the radius (a 50 m radius refused every laptop at ±55–69 m all day).
  if p_accuracy is null or p_accuracy <= 0 or p_accuracy > public._att_accuracy_max(s.att_radius_m) then
    raise exception 'Your location is not accurate enough (±% m; it must be ±% m or better). On a phone, turn on precise location (GPS). On a laptop, Wi-Fi location is often too rough: use your phone, or move near a window, and try again.',
      coalesce(round(p_accuracy)::text, '?'), public._att_accuracy_max(s.att_radius_m);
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

-- ---------------------------------------------------------------- 2) boot_data
-- Karachi → Tokyo is a long round trip; the first screen used to make ~10 requests. This returns the same data in
-- one. SECURITY INVOKER: every part is read with the caller's own rights (row security, the same functions the
-- app calls one by one), so it can never show more than those calls would. A part the caller may not read (or that
-- fails) is left out and the app falls back to its own request for it.
create or replace function public.boot_data(p_month date default null, p_touch boolean default false)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  me    public.profiles;
  out   jsonb := '{}'::jsonb;
  v     jsonb;
  month date := coalesce(p_month, date_trunc('month', public.pk_today())::date);
begin
  select * into me from public.profiles where id = (select auth.uid());
  if me.id is null then return out; end if;
  if p_touch then begin perform public.touch_last_seen(); exception when others then null; end; end if;

  begin out := out || jsonb_build_object('config', public.app_config()); exception when others then null; end;
  begin
    select coalesce(jsonb_agg(to_jsonb(x)), '[]') into v from public.my_announcements() x;
    out := out || jsonb_build_object('announcements', v);
  exception when others then null; end;
  begin
    select coalesce(jsonb_agg(to_jsonb(x)), '[]') into v from public.late_comers(month) x;
    out := out || jsonb_build_object('late', v);
  exception when others then null; end;
  begin
    select coalesce(jsonb_agg(to_jsonb(x)), '[]') into v from public.early_leavers(month) x;
    out := out || jsonb_build_object('early', v);
  exception when others then null; end;

  if me.role = 'student' then
    begin
      select coalesce(jsonb_agg(jsonb_build_object('task_id', t.task_id, 'level_id', t.level_id, 'status', t.status, 'proof', t.proof,
               'feedback', t.feedback, 'reviewed_at', t.reviewed_at, 'updated_at', t.updated_at, 'source', t.source, 'proof_note', t.proof_note)), '[]')
        into v from public.task_progress t where t.student_id = me.id;
      out := out || jsonb_build_object('progress', v);
    exception when others then null; end;
    begin
      select coalesce(jsonb_agg(to_jsonb(o) order by o.day desc), '[]') into v
        from public.outreach_logs o where o.student_id = me.id and o.day >= public.pk_today() - 60;
      out := out || jsonb_build_object('outreach', v);
    exception when others then null; end;
  else
    begin
      select coalesce(jsonb_agg(to_jsonb(x)), '[]') into v from public.admin_overview() x;
      out := out || jsonb_build_object('overview', v);
    exception when others then null; end;
    begin out := out || jsonb_build_object('watch', public.my_watch()); exception when others then null; end;
    if public.has_perm('students.create') then begin
      select coalesce(jsonb_agg(to_jsonb(x)), '[]') into v from public.signup_pending() x;
      out := out || jsonb_build_object('signups', v);
    exception when others then null; end; end if;
    if public.has_perm('review') then begin
      select coalesce(jsonb_agg(q.j order by q.updated_at), '[]') into v from (
        select t.updated_at, jsonb_build_object('student_id', t.student_id, 'task_id', t.task_id, 'level_id', t.level_id, 'status', t.status,
               'proof', t.proof, 'feedback', t.feedback, 'reviewed_at', t.reviewed_at, 'updated_at', t.updated_at, 'proof_note', t.proof_note,
               'profiles', (select jsonb_build_object('full_name', p.full_name, 'track_id', p.track_id, 'batch', p.batch, 'avatar_version', p.avatar_version)
                              from public.profiles p where p.id = t.student_id)) j
          from public.task_progress t where t.status = 'submitted' order by t.updated_at limit 200) q;
      out := out || jsonb_build_object('queue', v);
    exception when others then null; end; end if;
    if public.has_perm('attendance') then begin
      select coalesce(jsonb_agg(to_jsonb(l) order by l.created_at desc), '[]') into v from (
        select id, student_id, day_from, day_to, reason, status, decided_at, decision_note, created_at from public.leave_requests
         where status = 'pending' or decided_at >= now() - interval '30 days' order by created_at desc limit 100) l;
      out := out || jsonb_build_object('leave', v);
    exception when others then null; end; end if;
  end if;
  return out;
end;
$$;
revoke all on function public.boot_data(date, boolean) from public, anon;
grant execute on function public.boot_data(date, boolean) to authenticated;

notify pgrst, 'reload schema';
