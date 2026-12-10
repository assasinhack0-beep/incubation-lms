-- Item 15: unexpected errors in the app, so the super admin can see what breaks for people.
-- Kept small on purpose: user id + page + message only (no emails, names, form contents, locations),
-- capped per person and overall, repeats folded into one row, and kept for 30 days.

create table if not exists public.client_errors (
  id        bigint generated always as identity primary key,
  at        timestamptz not null default now(),
  last_at   timestamptz not null default now(),
  user_id   uuid references public.profiles (id) on delete cascade,
  route     text not null check (length(route) <= 120),
  message   text not null check (length(message) <= 300),
  kind      text not null default 'error' check (kind in ('error', 'crash', 'request')),
  hits      int not null default 1
);
create index if not exists client_errors_at_idx on public.client_errors (last_at desc);
create index if not exists client_errors_dedupe_idx on public.client_errors (user_id, route, message);

alter table public.client_errors enable row level security;
revoke all on public.client_errors from anon, authenticated;
-- No policies: reads and writes go only through the two functions below.

-- Called by the app when something unexpected happens. Never raises (a failing error report must not
-- cause another error report); over a limit it quietly drops the report.
create or replace function public.log_client_error(p_route text, p_message text, p_kind text default 'error')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_route text := left(coalesce(nullif(trim(p_route), ''), '?'), 120);
  v_msg   text := left(coalesce(nullif(trim(p_message), ''), '?'), 300);
  v_kind  text := case when p_kind in ('error', 'crash', 'request') then p_kind else 'error' end;
  v_start timestamptz := to_timestamp(floor(extract(epoch from now()) / 600) * 600);
  v_hits  int;
begin
  if v_uid is null then return; end if;
  -- Scrub anything that looks like an email address or a long number, just in case.
  v_msg := regexp_replace(v_msg, '[^\s@]+@[^\s@]+', '[email]', 'g');
  v_msg := regexp_replace(v_msg, '\d{7,}', '[number]', 'g');

  -- Same error again from the same person on the same page within a day: count it, don't add a row.
  update public.client_errors set hits = hits + 1, last_at = now()
   where id = (select id from public.client_errors
                where user_id = v_uid and route = v_route and message = v_msg and last_at > now() - interval '1 day'
                order by last_at desc limit 1);
  if found then return; end if;

  -- At most 20 new reports per person per 10 minutes, and 300 per hour for everyone together.
  insert into public.rate_limits as r (user_id, action, window_start, hits) values (v_uid, 'client_error', v_start, 1)
  on conflict (user_id, action, window_start) do update set hits = r.hits + 1
  returning hits into v_hits;
  if v_hits > 20 then return; end if;
  if (select count(*) from public.client_errors where at > now() - interval '1 hour') >= 300 then return; end if;

  insert into public.client_errors (user_id, route, message, kind) values (v_uid, v_route, v_msg, v_kind);
  if random() < 0.02 then delete from public.client_errors where last_at < now() - interval '30 days'; end if;
end;
$$;

revoke all on function public.log_client_error(text, text, text) from public, anon;
grant execute on function public.log_client_error(text, text, text) to authenticated;

-- Super admin only: newest first, 50 at a time.
create or replace function public.list_client_errors(p_before timestamptz default null)
returns table (id bigint, at timestamptz, last_at timestamptz, user_name text, route text, message text, kind text, hits int)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select public.is_super_admin()) then
    raise exception 'Only the super admin can see app errors.' using errcode = '42501';
  end if;
  return query
    select e.id, e.at, e.last_at, p.full_name, e.route, e.message, e.kind, e.hits
      from public.client_errors e
      left join public.profiles p on p.id = e.user_id
     where p_before is null or e.last_at < p_before
     order by e.last_at desc
     limit 50;
end;
$$;

revoke all on function public.list_client_errors(timestamptz) from public, anon;
grant execute on function public.list_client_errors(timestamptz) to authenticated;
