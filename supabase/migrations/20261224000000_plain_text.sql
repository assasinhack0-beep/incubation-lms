-- No emoji in app text (Ameen's request). Push titles used to start with an emoji
-- (e.g. "📍 Mark your attendance"). Rather than redefine every function that sends one,
-- _notify drops any emoji at the start of a title, so old and new callers all send plain text.
-- The '🤖 ' prefix on AI feedback stays in the data as a marker; the app shows a Bot icon instead.

create or replace function public._notify(p_user uuid, p_type text, p_title text, p_body text, p_url text, p_tag text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text := regexp_replace(coalesce(p_title, ''), '^[\U0001F000-\U0001FAFF←-⇿⌀-⏿☀-➿⬀-⯿️‍\s]+', '');
begin
  insert into public.notification_queue (user_id, type, title, body, url, tag)
  select p.id, p_type, left(v_title, 120), left(coalesce(p_body, ''), 400), coalesce(p_url, '/'), p_tag
    from public.profiles p
   where p.id = p_user
     and p.is_active
     and (p_type = 'test' or not (p_type = any (p.notify_off)))
     and exists (select 1 from public.push_subscriptions s where s.user_id = p.id);
end;
$$;
revoke all on function public._notify(uuid, text, text, text, text, text) from public, anon, authenticated;

-- Student watch: plain summary without the party emoji.
create or replace function public._watch_plain(p_items jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when jsonb_array_length(p_items) = 0 then 'Nobody is slipping right now.' else
    jsonb_array_length(p_items) || case when jsonb_array_length(p_items) = 1 then ' student needs' else ' students need' end || ' attention: ' ||
    (select string_agg(n || ' ' || label, ', ' order by n desc)
       from (select count(*) as n,
                    case x->>'code' when 'idle' then 'inactive' when 'absent' then 'absent in a row' when 'late' then 'often late'
                                    when 'rejected' then 'work sent back often' else 'outreach dropping' end as label
               from jsonb_array_elements(p_items) i, jsonb_array_elements(i->'reasons') x group by 2) c) || '.'
  end
$$;

update public.watch_reports set summary = 'Nobody is slipping right now.' where summary = 'Nobody is slipping right now. 🎉';
update public.notification_queue
   set title = regexp_replace(title, '^[\U0001F000-\U0001FAFF←-⇿⌀-⏿☀-➿⬀-⯿️‍\s]+', '')
 where sent_at is null and title ~ '^[\U0001F000-\U0001FAFF←-⇿⌀-⏿☀-➿⬀-⯿️‍]';
