-- =====================================================================
-- Incubation LMS — Attendance (location lock), announcements and push
-- notifications. Paste this whole file into Supabase → SQL Editor → Run.
-- Safe to re-run. Needs the first migration (…_init.sql) to be in place.
-- Everything here works on the Supabase free plan.
-- =====================================================================

create extension if not exists pg_net with schema extensions;   -- lets the database call the push function
create extension if not exists pg_cron with schema pg_catalog;  -- runs the reminders on a schedule

-- All attendance dates and reminder times use Pakistan time.
create or replace function public.pk_now()
returns timestamp
language sql
stable
set search_path = ''
as $$ select (now() at time zone 'Asia/Karachi') $$;

create or replace function public.pk_today()
returns date
language sql
stable
set search_path = ''
as $$ select (now() at time zone 'Asia/Karachi')::date $$;

-- ---------------------------------------------------------------------
-- App settings (a single row): attendance place + push keys
-- ---------------------------------------------------------------------

create table if not exists public.app_settings (
  id               int primary key default 1 check (id = 1),
  att_place        text check (char_length(att_place) <= 80),
  att_lat          double precision check (att_lat between -90 and 90),
  att_lng          double precision check (att_lng between -180 and 180),
  att_radius_m     int not null default 150 check (att_radius_m between 20 and 2000),
  att_start        time,             -- optional daily window (Pakistan time)
  att_end          time,
  att_days         int[] not null default '{1,2,3,4,5,6}' check (att_days <@ '{1,2,3,4,5,6,7}'), -- ISO weekdays, 1 = Monday
  att_since        date,             -- first day attendance counts
  vapid_public_key text check (char_length(vapid_public_key) <= 200),
  push_subject     text check (char_length(push_subject) <= 200),
  -- The push Edge Function's address (other functions are derived from it). Project-specific, so not hard-coded.
  push_url         text,             -- set from the app: Settings → "Use this project" (see docs/MIGRATE_REGION.md)
  updated_at       timestamptz not null default now(),
  check (att_start is null or att_end is null or att_start < att_end)
);

insert into public.app_settings (id) values (1) on conflict (id) do nothing;

alter table public.app_settings enable row level security;

drop policy if exists "settings: admins read" on public.app_settings;
create policy "settings: admins read" on public.app_settings
  for select to authenticated using ((select public.is_admin()));

drop policy if exists "settings: admins update" on public.app_settings;
create policy "settings: admins update" on public.app_settings
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

revoke all on public.app_settings from anon;
revoke insert, delete on public.app_settings from authenticated;
revoke update on public.app_settings from authenticated;
grant update (att_place, att_lat, att_lng, att_radius_m, att_start, att_end, att_days, vapid_public_key, push_subject)
  on public.app_settings to authenticated;

create or replace function public.app_settings_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  if new.att_lat is not null and new.att_since is null then
    new.att_since := public.pk_today();
  end if;
  return new;
end;
$$;

drop trigger if exists app_settings_touch on public.app_settings;
create trigger app_settings_touch before update on public.app_settings
  for each row execute function public.app_settings_touch();

-- What every signed-in member may know (never the exact coordinates).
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
    'att_days', to_jsonb(s.att_days),
    'att_since', s.att_since,
    'vapid_public_key', s.vapid_public_key,
    'today', public.pk_today()
  )
  from public.app_settings s
  where s.id = 1 and (select auth.uid()) is not null;
$$;

-- ---------------------------------------------------------------------
-- Attendance: one row per student per day. Only date, time, distance and
-- GPS accuracy are kept, never the coordinates themselves.
-- ---------------------------------------------------------------------

create table if not exists public.attendance (
  student_id  uuid not null references public.profiles (id) on delete cascade,
  day         date not null,
  status      text not null check (status in ('present', 'absent', 'leave')),
  source      text not null default 'gps' check (source in ('gps', 'manual')),
  marked_at   timestamptz not null default now(),
  distance_m  int,
  accuracy_m  int,
  note        text check (char_length(note) <= 300),
  marked_by   uuid references public.profiles (id) on delete set null,
  primary key (student_id, day)
);

create index if not exists attendance_day_idx on public.attendance (day);

alter table public.attendance enable row level security;

drop policy if exists "attendance: read own or admin" on public.attendance;
create policy "attendance: read own or admin" on public.attendance
  for select to authenticated
  using (student_id = (select auth.uid()) or (select public.is_admin()));

-- All writes go through mark_attendance / admin_set_attendance.
revoke all on public.attendance from anon;
revoke insert, update, delete on public.attendance from authenticated;

create or replace function public._fmt_time(t time)
returns text
language sql
immutable
set search_path = ''
as $$ select to_char(date '2000-01-01' + t, 'FMHH12:MI AM') $$;

-- Student marks attendance. The distance check happens here, on the server.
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
    if v_row.status = 'present' then
      raise exception 'Already marked today at %.', to_char(v_row.marked_at at time zone 'Asia/Karachi', 'FMHH12:MI AM');
    end if;
    raise exception 'Your trainer already recorded today as "%".', v_row.status;
  end if;

  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Could not read your location. Please try again.';
  end if;
  if p_accuracy is null or p_accuracy <= 0 or p_accuracy > s.att_radius_m then
    raise exception 'Your GPS is not accurate enough (±% m, needs ±% m or better). Turn on precise location, go near a window or outside, and try again.',
      coalesce(round(p_accuracy)::text, '?'), s.att_radius_m;
  end if;

  -- Haversine distance in metres.
  v_dist := 2 * 6371000 * asin(sqrt(
      power(sin(radians(p_lat - s.att_lat) / 2), 2)
    + cos(radians(s.att_lat)) * cos(radians(p_lat)) * power(sin(radians(p_lng - s.att_lng) / 2), 2)
  ));

  if v_dist > s.att_radius_m then
    raise exception 'You are % m away from %. Come within % m to mark attendance.',
      round(v_dist), coalesce(nullif(s.att_place, ''), 'the center'), s.att_radius_m;
  end if;

  insert into public.attendance (student_id, day, status, source, marked_at, distance_m, accuracy_m)
  values (me.id, v_day, 'present', 'gps', now(), round(v_dist), round(p_accuracy))
  returning * into v_row;

  return jsonb_build_object('day', v_row.day, 'status', v_row.status, 'marked_at', v_row.marked_at,
                            'distance_m', v_row.distance_m, 'accuracy_m', v_row.accuracy_m);
end;
$$;

-- Trainer marks / overrides / clears a day (p_status null = clear).
create or replace function public.admin_set_attendance(p_student uuid, p_day date, p_status text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Only trainers can edit attendance.'; end if;
  if p_day > public.pk_today() then raise exception 'You cannot mark attendance for a future day.'; end if;
  if not exists (select 1 from public.profiles where id = p_student and role = 'student') then
    raise exception 'Student not found.';
  end if;
  if p_status is null then
    delete from public.attendance where student_id = p_student and day = p_day;
    return;
  end if;
  if p_status not in ('present', 'absent', 'leave') then raise exception 'Unknown status.'; end if;
  insert into public.attendance (student_id, day, status, source, marked_at, note, marked_by)
  values (p_student, p_day, p_status, 'manual', now(), nullif(btrim(p_note), ''), (select auth.uid()))
  on conflict (student_id, day) do update
    set status = excluded.status, source = 'manual', note = excluded.note, marked_by = excluded.marked_by;
end;
$$;

-- ---------------------------------------------------------------------
-- Announcements (shown in the app and sent as push)
-- ---------------------------------------------------------------------

create table if not exists public.announcements (
  id              uuid primary key default gen_random_uuid(),
  created_by      uuid references public.profiles (id) on delete set null default auth.uid(),
  title           text not null check (char_length(btrim(title)) between 1 and 120),
  body            text not null default '' check (char_length(body) <= 2000),
  audience        text not null default 'all' check (audience in ('all', 'batch', 'track')),
  audience_value  text,
  created_at      timestamptz not null default now(),
  check ((audience = 'all') = (audience_value is null))
);

create index if not exists announcements_created_idx on public.announcements (created_at desc);

alter table public.announcements enable row level security;

drop policy if exists "announcements: read relevant" on public.announcements;
create policy "announcements: read relevant" on public.announcements
  for select to authenticated
  using (
    (select public.is_admin())
    or audience = 'all'
    or (audience = 'batch' and audience_value = (select p.batch from public.profiles p where p.id = (select auth.uid())))
    or (audience = 'track' and audience_value = (select p.track_id from public.profiles p where p.id = (select auth.uid())))
  );

drop policy if exists "announcements: admins write" on public.announcements;
create policy "announcements: admins write" on public.announcements
  for insert to authenticated with check ((select public.is_admin()) and created_by = (select auth.uid()));

drop policy if exists "announcements: admins delete" on public.announcements;
create policy "announcements: admins delete" on public.announcements
  for delete to authenticated using ((select public.is_admin()));

revoke all on public.announcements from anon;
revoke update on public.announcements from authenticated;

-- ---------------------------------------------------------------------
-- Push notifications
-- ---------------------------------------------------------------------

-- Which notification types a person switched off (default: all on).
alter table public.profiles add column if not exists notify_off text[] not null default '{}';
alter table public.profiles drop constraint if exists profiles_notify_off_check;
alter table public.profiles add constraint profiles_notify_off_check
  check (notify_off <@ '{attendance,streak,review,level,announcement,submissions,summary}'::text[]);
grant update (full_name, notify_off) on public.profiles to authenticated;

-- One row per device (browser) that allowed notifications.
create table if not exists public.push_subscriptions (
  endpoint    text primary key check (char_length(endpoint) <= 1000),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  p256dh      text not null check (char_length(p256dh) <= 200),
  auth        text not null check (char_length(auth) <= 100),
  user_agent  text check (char_length(user_agent) <= 300),
  created_at  timestamptz not null default now(),
  last_ok_at  timestamptz
);

create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

drop policy if exists "push: read own" on public.push_subscriptions;
create policy "push: read own" on public.push_subscriptions
  for select to authenticated using (user_id = (select auth.uid()));

revoke all on public.push_subscriptions from anon;
revoke insert, update, delete on public.push_subscriptions from authenticated;

create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null or not public.is_active_member() then raise exception 'Not signed in.'; end if;
  if p_endpoint !~ '^https://' then raise exception 'Invalid push address.'; end if;
  -- A shared computer moves to whoever signed in last.
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth, user_agent)
  values (p_endpoint, uid, p_p256dh, p_auth, left(p_user_agent, 300))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
        user_agent = excluded.user_agent, created_at = now();
  -- Keep at most 8 devices per person.
  delete from public.push_subscriptions
   where user_id = uid
     and endpoint in (select endpoint from public.push_subscriptions where user_id = uid order by created_at desc offset 8);
end;
$$;

create or replace function public.delete_push_subscription(p_endpoint text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = (select auth.uid());
$$;

-- Outbox. Rows are written by triggers / schedules and sent by the Edge Function.
create table if not exists public.notification_queue (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  type        text not null,
  title       text not null,
  body        text not null default '',
  url         text not null default '/',
  tag         text,
  created_at  timestamptz not null default now(),
  sent_at     timestamptz,
  devices     int,
  error       text
);

create index if not exists notification_queue_pending_idx on public.notification_queue (id) where sent_at is null;
create index if not exists notification_queue_created_idx on public.notification_queue (created_at);

alter table public.notification_queue enable row level security;
revoke all on public.notification_queue from anon, authenticated;

-- Wake the Edge Function. Never lets a push problem break the action that caused it.
create or replace function public._kick_push()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_url text;
begin
  select push_url into v_url from public.app_settings where id = 1 and vapid_public_key is not null;
  if v_url is null then return; end if;
  perform net.http_post(url := v_url, body := '{}'::jsonb, headers := '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 30000);
exception when others then
  raise warning 'push kick failed: %', sqlerrm;
end;
$$;

create or replace function public.notification_queue_kick()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._kick_push();
  return null;
end;
$$;

drop trigger if exists notification_queue_kick on public.notification_queue;
create trigger notification_queue_kick after insert on public.notification_queue
  for each statement execute function public.notification_queue_kick();

-- Queue a notification if the person is active, has a device, and has not switched the type off.
create or replace function public._notify(p_user uuid, p_type text, p_title text, p_body text, p_url text, p_tag text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notification_queue (user_id, type, title, body, url, tag)
  select p.id, p_type, left(p_title, 120), left(coalesce(p_body, ''), 400), coalesce(p_url, '/'), p_tag
    from public.profiles p
   where p.id = p_user
     and p.is_active
     and (p_type = 'test' or not (p_type = any (p.notify_off)))
     and exists (select 1 from public.push_subscriptions s where s.user_id = p.id);
end;
$$;

-- "Send me a test notification" from Settings.
create or replace function public.send_test_push()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare n int;
begin
  if not public.is_active_member() then raise exception 'Not signed in.'; end if;
  if not exists (select 1 from public.app_settings where id = 1 and vapid_public_key is not null) then
    raise exception 'Notifications are not set up yet (no VAPID key).';
  end if;
  select count(*) into n from public.push_subscriptions where user_id = (select auth.uid());
  if n = 0 then raise exception 'Notifications are not turned on for any of your devices.'; end if;
  perform public._notify((select auth.uid()), 'test', '🔔 Test notification', 'Notifications work on this device.', '/', 'test');
  return n;
end;
$$;

-- Called only by the Edge Function (service role): take pending rows to send.
create or replace function public.push_claim(p_limit int default 200)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_items jsonb; v_cfg public.app_settings;
begin
  select * into v_cfg from public.app_settings where id = 1;
  with claimed as (
    update public.notification_queue q
       set sent_at = now()
     where q.id in (select id from public.notification_queue where sent_at is null order by id limit p_limit for update skip locked)
     returning q.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth,
           'payload', jsonb_build_object('title', c.title, 'body', c.body, 'url', c.url, 'tag', c.tag, 'type', c.type))), '[]'::jsonb)
    into v_items
    from claimed c
    join public.push_subscriptions s on s.user_id = c.user_id;
  return jsonb_build_object('public_key', v_cfg.vapid_public_key, 'subject', v_cfg.push_subject, 'items', v_items);
end;
$$;

-- Called only by the Edge Function: record results, drop dead devices.
create or replace function public.push_report(p_results jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- p_results: [{ "id": 1, "endpoint": "...", "ok": true|false, "gone": bool, "error": "..." }]
  update public.notification_queue q
     set devices = r.ok_count, error = r.err
    from (
      select (x->>'id')::bigint as id,
             count(*) filter (where (x->>'ok')::boolean)::int as ok_count,
             max(x->>'error') as err
        from jsonb_array_elements(p_results) x
       group by 1
    ) r
   where q.id = r.id;

  update public.push_subscriptions s set last_ok_at = now()
   where s.endpoint in (select x->>'endpoint' from jsonb_array_elements(p_results) x where (x->>'ok')::boolean);

  delete from public.push_subscriptions
   where endpoint in (select x->>'endpoint' from jsonb_array_elements(p_results) x where (x->>'gone')::boolean);
end;
$$;

-- Trainer's view of whether push works (shown in Settings).
create or replace function public.admin_push_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Only trainers can view this.'; end if;
  return jsonb_build_object(
    'devices', (select count(*) from public.push_subscriptions),
    'people', (select count(distinct user_id) from public.push_subscriptions),
    'sent_24h', (select count(*) from public.notification_queue where created_at > now() - interval '24 hours' and coalesce(devices, 0) > 0),
    'waiting', (select count(*) from public.notification_queue where sent_at is null),
    'last_error', (select error from public.notification_queue where error is not null and created_at > now() - interval '24 hours' order by id desc limit 1),
    'cron', exists (select 1 from cron.job where jobname = 'incubation-lms-schedules')
  );
end;
$$;

-- ---------------------------------------------------------------------
-- Reviews: one call that updates the task and notifies the student.
-- p_ctx carries titles from the roadmap content (which lives in the app):
--   { task_title, level_number, level_title, level_slug, level_task_ids[],
--     next_number, next_title, next_slug }
-- ---------------------------------------------------------------------

create or replace function public.admin_review(p_student uuid, p_task_id text, p_status text, p_feedback text, p_ctx jsonb default '{}'::jsonb)
returns public.task_progress
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_row public.task_progress;
  new_row public.task_progress;
  v_fb    text := nullif(btrim(p_feedback), '');
  v_task  text := coalesce(nullif(p_ctx->>'task_title', ''), 'your task');
  v_url   text := coalesce('/app/level/' || nullif(p_ctx->>'level_slug', ''), '/app');
  v_ids   text[];
  v_left  int;
begin
  if not public.is_admin() then raise exception 'Only trainers can review.'; end if;
  if p_status not in ('approved', 'changes_requested') then raise exception 'Unknown review status.'; end if;

  select * into old_row from public.task_progress where student_id = p_student and task_id = p_task_id for update;
  if old_row.student_id is null then raise exception 'This task was not submitted.'; end if;

  update public.task_progress
     set status = p_status, feedback = v_fb
   where student_id = p_student and task_id = p_task_id
  returning * into new_row;

  if p_status = 'approved' and old_row.status is distinct from 'approved' then
    perform public._notify(p_student, 'review', '✅ Approved: ' || v_task,
      coalesce('Trainer: "' || v_fb || '"', 'Nice work. Keep going!'), v_url, 'review:' || p_task_id);
  elsif p_status = 'changes_requested' and old_row.status is distinct from 'changes_requested' then
    perform public._notify(p_student, 'review', '✏️ Changes requested: ' || v_task,
      coalesce(v_fb, 'Open the task to see what to fix.'), v_url, 'review:' || p_task_id);
  elsif v_fb is distinct from old_row.feedback and v_fb is not null then
    perform public._notify(p_student, 'review', '💬 Trainer feedback: ' || v_task, v_fb, v_url, 'review:' || p_task_id);
  end if;

  -- Level unlocked? Only when this approval completed the level.
  if p_status = 'approved' and old_row.status not in ('done', 'approved') and jsonb_typeof(p_ctx->'level_task_ids') = 'array' then
    select array_agg(x) into v_ids from jsonb_array_elements_text(p_ctx->'level_task_ids') x;
    select count(*) into v_left
      from unnest(v_ids) t(id)
     where not exists (select 1 from public.task_progress tp
                        where tp.student_id = p_student and tp.task_id = t.id and tp.status in ('done', 'approved'));
    if v_left = 0 then
      if nullif(p_ctx->>'next_title', '') is not null then
        perform public._notify(p_student, 'level',
          '🔓 Level ' || (p_ctx->>'next_number') || ' unlocked: ' || (p_ctx->>'next_title'),
          'You finished Level ' || (p_ctx->>'level_number') || ' (' || (p_ctx->>'level_title') || '). On to the next one!',
          coalesce('/app/level/' || nullif(p_ctx->>'next_slug', ''), '/app'), 'review:' || p_task_id);
      else
        perform public._notify(p_student, 'level', '🏆 Roadmap complete!',
          'You finished every level. Amazing work!', '/app', 'review:' || p_task_id);
      end if;
    end if;
  end if;

  return new_row;
end;
$$;

-- New announcement → push to everyone it is for.
create or replace function public.announcement_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._notify(p.id, 'announcement', '📣 ' || new.title, left(new.body, 300), '/app', 'announcement:' || new.id)
     from public.profiles p
    where p.role = 'student' and p.is_active
      and (new.audience = 'all'
           or (new.audience = 'batch' and p.batch = new.audience_value)
           or (new.audience = 'track' and p.track_id = new.audience_value));
  return null;
end;
$$;

drop trigger if exists announcement_notify on public.announcements;
create trigger announcement_notify after insert on public.announcements
  for each row execute function public.announcement_notify();

-- ---------------------------------------------------------------------
-- Scheduled notifications. One cron job every 5 minutes runs this; each
-- job below fires at most once per day (or hour) thanks to schedule_log.
-- ---------------------------------------------------------------------

create table if not exists public.schedule_log (
  job     text not null,
  slot    text not null,
  ran_at  timestamptz not null default now(),
  primary key (job, slot)
);
alter table public.schedule_log enable row level security;
revoke all on public.schedule_log from anon, authenticated;

-- Claim a slot; true only the first time.
create or replace function public._claim_slot(p_job text, p_slot text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.schedule_log (job, slot) values (p_job, p_slot);
  return true;
exception when unique_violation then
  return false;
end;
$$;

-- Is it time for a daily job at p_at (Pakistan time)? Fires in the 2 hours after p_at.
create or replace function public._due(p_at time)
returns boolean
language sql
stable
set search_path = ''
as $$
  select public.pk_now()::time >= p_at and public.pk_now()::time < p_at + interval '2 hours'
$$;

create or replace function public._names(p_names text[], p_max int default 5)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when coalesce(array_length(p_names, 1), 0) = 0 then 'none'
    when array_length(p_names, 1) <= p_max then array_to_string(p_names, ', ')
    else array_to_string(p_names[1:p_max], ', ') || ' +' || (array_length(p_names, 1) - p_max)
  end
$$;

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
  if s.vapid_public_key is null then return; end if;  -- push not set up yet

  v_workday := extract(isodow from v_today)::int = any (s.att_days);
  v_start := coalesce(s.att_start, time '09:00');
  v_end := coalesce(s.att_end, time '17:00');

  -- 1) Students: attendance reminder when the window opens.
  if s.att_lat is not null and v_workday and public._due(v_start)
     and public._claim_slot('attendance', v_today::text) then
    perform public._notify(p.id, 'attendance', '📍 Mark your attendance',
        'Attendance is open' || coalesce(' until ' || public._fmt_time(s.att_end), '') ||
        coalesce('. Be at ' || nullif(s.att_place, ''), '') || '.',
        '/app', 'attendance')
      from public.profiles p
     where p.role = 'student' and p.is_active
       and not exists (select 1 from public.attendance a where a.student_id = p.id and a.day = v_today);
  end if;

  -- 2) Students: "streak ends tonight" at 8 PM if active yesterday but not today.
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
        from public.profiles p
        join runs on runs.student_id = p.id
       where p.role = 'student' and p.is_active
         and not exists (select 1 from act where act.student_id = p.id and act.d = v_today)
         and runs.grp = (select r2.grp from runs r2 where r2.student_id = p.id and r2.d = v_today - 1)
       group by p.id
    loop
      perform public._notify(r.id, 'streak',
        '🔥 Your ' || r.n || '-day streak ends tonight',
        'Tick one task or log your outreach before midnight to keep it alive.', '/app', 'streak');
    end loop;
  end if;

  -- 3) Trainers: new submissions, batched at most once an hour (8 AM – 10 PM).
  if v_now::time between time '08:00' and time '22:00'
     and public._claim_slot('submissions', to_char(v_now, 'YYYY-MM-DD HH24')) then
    select max(ran_at) into v_last from public.schedule_log
     where job = 'submissions' and slot <> to_char(v_now, 'YYYY-MM-DD HH24');
    select count(*)::int, array_agg(distinct p.full_name)
      into v_total, v_names
      from public.task_progress t join public.profiles p on p.id = t.student_id
     where t.status = 'submitted' and t.updated_at > coalesce(v_last, now() - interval '1 hour');
    if v_total > 0 then
      select count(*)::int into v_present from public.task_progress where status = 'submitted';
      perform public._notify(p.id, 'submissions',
          '📥 ' || v_total || ' new submission' || case when v_total > 1 then 's' else '' end || ' to review',
          'From ' || public._names(v_names, 3) || '. ' || v_present || ' waiting in total.',
          '/admin/review', 'submissions')
        from public.profiles p where p.role = 'admin' and p.is_active;
    end if;
  end if;

  -- 4) Trainers: daily summary after the attendance window closes.
  if v_workday and public._due(v_end + interval '15 minutes')
     and public._claim_slot('summary', v_today::text) then
    select count(*) filter (where a.status = 'present')::int,
           count(*)::int,
           array_agg(p.full_name order by p.full_name) filter (where a.status is distinct from 'present' and a.status is distinct from 'leave')
      into v_present, v_total, v_absent
      from public.profiles p
      left join public.attendance a on a.student_id = p.id and a.day = v_today
     where p.role = 'student' and p.is_active;

    select array_agg(p.full_name order by p.full_name) into v_stuck
      from public.profiles p
     where p.role = 'student' and p.is_active and p.created_at < now() - interval '3 days'
       and coalesce(greatest(
             (select max(t.updated_at) from public.task_progress t where t.student_id = p.id),
             (select max(o.updated_at) from public.outreach_logs o where o.student_id = p.id)
           ), '-infinity'::timestamptz) < now() - interval '3 days';

    if v_total > 0 then
      perform public._notify(p.id, 'summary', '📋 Today: ' || v_present || '/' || v_total || ' present',
          case when s.att_lat is not null then 'Absent: ' || public._names(v_absent) || '. ' else '' end ||
          'Stuck 3+ days: ' || public._names(v_stuck) || '.',
          '/admin/attendance', 'summary')
        from public.profiles p where p.role = 'admin' and p.is_active;
    end if;
  end if;

  -- Retry anything that was queued but never picked up, then tidy old rows.
  if exists (select 1 from public.notification_queue where sent_at is null and created_at < now() - interval '2 minutes') then
    perform public._kick_push();
  end if;
  delete from public.notification_queue where created_at < now() - interval '14 days';
  delete from public.schedule_log where ran_at < now() - interval '30 days';
end;
$$;

-- Schedule it (every 5 minutes; costs nothing unless something is due).
do $$
begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'incubation-lms-schedules';
  perform cron.schedule('incubation-lms-schedules', '*/5 * * * *', 'select public.run_schedules()');
end;
$$;

-- ---------------------------------------------------------------------
-- Permissions for the new functions
-- ---------------------------------------------------------------------

revoke all on function public.pk_now() from public, anon;
revoke all on function public.pk_today() from public, anon;
revoke all on function public.app_config() from public, anon;
revoke all on function public.mark_attendance(double precision, double precision, double precision) from public, anon;
revoke all on function public.admin_set_attendance(uuid, date, text, text) from public, anon;
revoke all on function public.save_push_subscription(text, text, text, text) from public, anon;
revoke all on function public.delete_push_subscription(text) from public, anon;
revoke all on function public.send_test_push() from public, anon;
revoke all on function public.admin_push_status() from public, anon;
revoke all on function public.admin_review(uuid, text, text, text, jsonb) from public, anon;
revoke all on function public.push_claim(int) from public, anon, authenticated;
revoke all on function public.push_report(jsonb) from public, anon, authenticated;
revoke all on function public._kick_push() from public, anon, authenticated;
revoke all on function public._notify(uuid, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public._claim_slot(text, text) from public, anon, authenticated;
revoke all on function public.run_schedules() from public, anon, authenticated;

grant execute on function public.pk_now() to authenticated;
grant execute on function public.pk_today() to authenticated;
grant execute on function public.app_config() to authenticated;
grant execute on function public.mark_attendance(double precision, double precision, double precision) to authenticated;
grant execute on function public.admin_set_attendance(uuid, date, text, text) to authenticated;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;
grant execute on function public.delete_push_subscription(text) to authenticated;
grant execute on function public.send_test_push() to authenticated;
grant execute on function public.admin_push_status() to authenticated;
grant execute on function public.admin_review(uuid, text, text, text, jsonb) to authenticated;
grant execute on function public.push_claim(int) to service_role;
grant execute on function public.push_report(jsonb) to service_role;
