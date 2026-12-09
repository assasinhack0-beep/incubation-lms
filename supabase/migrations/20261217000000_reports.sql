-- Item 7: reports. Two read RPCs, both batch-scoped like everything else:
--   report_summary(from, to): one small row of period numbers per student the caller looks after.
--     Profile + all-time progress (done_ids) already come from admin_overview, which the app has cached,
--     so they are not sent twice.
--   report_student(student, from, to): everything for one student's report in one call.
-- Attendance follows the same rules as the app (src/lib/attendance.ts → attendanceStats): a scheduled
-- class day with no record counts as absent once it has passed; today stays open until marked; late counts
-- as attended; days before att_since / the student's join date are not counted.
-- Safe to re-run.

-- ------------------------------------------------------------------ attendance numbers (shared)
create or replace function public._att_stats(p_student uuid, p_joined date, p_from date, p_to date)
returns table (present int, late int, absent int, leave int)
language sql
stable
security definer
set search_path = ''
as $$
  with s as (select att_days, att_since from public.app_settings where id = 1),
  t as (select (public.pk_now())::date as today),
  days as (
    select d::date as day
      from t, generate_series(p_from, least(p_to, t.today), interval '1 day') d
  ),
  k as (
    select case
             when a.status is not null then a.status
             when s.att_since is null or d.day < greatest(s.att_since, p_joined) then 'before'
             when not (extract(isodow from d.day)::int = any (s.att_days)) then 'off'
             when d.day = t.today then 'open'
             else 'absent'
           end as kind
      from days d cross join s cross join t
      left join public.attendance a on a.student_id = p_student and a.day = d.day
  )
  select (count(*) filter (where kind in ('present', 'late')))::int,
         (count(*) filter (where kind = 'late'))::int,
         (count(*) filter (where kind = 'absent'))::int,
         (count(*) filter (where kind = 'leave'))::int
    from k
$$;

-- ------------------------------------------------------------------ all students in scope
create or replace function public.report_summary(p_from date, p_to date)
returns table (
  id uuid,
  tasks_done int, reviews_ok int, reviews_changes int,
  att_present int, att_late int, att_absent int, att_leave int, leave_requests int,
  touches int, replies int, calls int, clients int, outreach_days int,
  ai_approve int, ai_changes int
)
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
         coalesce(ai.ok, 0), coalesce(ai.changes, 0)
    from public.profiles p
    cross join lateral public._att_stats(p.id, (p.created_at at time zone 'Asia/Karachi')::date, p_from, p_to) st
    left join lateral (
      select (count(*) filter (where t.status in ('done', 'approved') and t.updated_at >= v_from_ts and t.updated_at < v_to_ts))::int as done,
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
   where p.role = 'student' and p.id = any (v_ids);
end;
$$;

-- ------------------------------------------------------------------ one student
create or replace function public.report_student(p_student uuid, p_from date, p_to date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
    'leaves', coalesce((
      select jsonb_agg(jsonb_build_object('day_from', l.day_from, 'day_to', l.day_to, 'reason', l.reason,
                                          'status', l.status, 'note', l.decision_note) order by l.day_from)
        from public.leave_requests l
       where l.student_id = p_student and l.day_from <= p_to and l.day_to >= p_from and l.status <> 'cancelled'), '[]'),
    'reviews', coalesce((
      select jsonb_agg(jsonb_build_object('task_id', t.task_id, 'status', t.status, 'feedback', t.feedback,
                                          'reviewed_at', t.reviewed_at, 'by', coalesce(rv.full_name, case when t.feedback like '🤖%' then 'AI reviewer' end))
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

revoke all on function public._att_stats(uuid, date, date, date) from public, anon, authenticated;
revoke all on function public.report_summary(date, date) from public, anon;
revoke all on function public.report_student(uuid, date, date) from public, anon;
grant execute on function public.report_summary(date, date) to authenticated;
grant execute on function public.report_student(uuid, date, date) to authenticated;
