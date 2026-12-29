-- Mission Tracker, sessions of 30 days and a welcome message.
--   Sessions : a person signs in again after 30 days, and a session closed anywhere stops reading at once. The approved
--              application keeps its own session: its access is stopped in private.pilots.
--   Welcome  : each new reader gets one message, after the first sign-in. The Edge Function "welcome" sends it with the token of
--              that person: the database gives it one address, the caller's own, and only when a message is due.

-- ---------- sessions
create function private.session_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.jwt()) ->> 'session_id' is null or exists (select 1 from auth.sessions s
    where s.id::text = (select auth.jwt()) ->> 'session_id' and s.user_id = (select auth.uid())
      and (private.my_tool() is not null or s.created_at > now() - interval '30 days'))
$$;

-- Same rule as in 20261229000000_pilot.sql, for a session that is still good.
create or replace function private.my_role() returns text
language sql stable security definer set search_path = '' as $$
  select m.role
  from auth.identities i
  join private.members m on m.email = lower(i.identity_data ->> 'email')
  where i.user_id = (select auth.uid())
    and i.provider in ('github', 'google')
    and (i.identity_data ->> 'email_verified') = 'true'
    and (private.my_tool() is null or (m.role = 'owner' and exists (select 1 from private.pilots p where p.client_id = private.my_tool())))
    and private.session_ok()
  order by m.role limit 1
$$;

-- ---------- welcome message: one row per person, gone with the access
create table private.welcomes (
  email    text primary key references private.members (email) on delete cascade,
  tries    integer not null default 0,
  asked_at timestamptz,
  sent_at  timestamptz
);
alter table private.welcomes enable row level security;
revoke all on private.welcomes from public, anon, authenticated, service_role;
-- People who already know the site do not need a welcome.
insert into private.welcomes (email, tries) select m.email, 3 from private.members m
  where m.role = 'reader' and exists (select 1 from auth.identities i where lower(i.identity_data ->> 'email') = m.email);

-- The caller's address in the access list, for a person on the site.
create function private.my_email() returns text
language sql stable security definer set search_path = '' as $$
  select m.email from auth.identities i join private.members m on m.email = lower(i.identity_data ->> 'email')
  where private.my_tool() is null and private.my_role() is not null and i.user_id = (select auth.uid())
    and i.provider in ('github', 'google') and (i.identity_data ->> 'email_verified') = 'true'
  order by m.role, m.email limit 1
$$;
-- Three tries at most, ten minutes apart, never after a success.
create function private.welcome_due(address text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.members where email = address and role = 'reader')
    and not exists (select 1 from private.welcomes w where w.email = address and (w.sent_at is not null or w.tries >= 3 or w.asked_at > now() - interval '10 minutes'))
$$;

-- Books the message and gives its address, or null when nothing is due. The owner gets a sample, once a minute at most.
create function public.welcome_claim() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare address text := private.my_email(); is_owner boolean := private.is_owner_in_person(); booked text;
begin
  if address is null then raise exception 'not authorised' using errcode = '42501'; end if;
  if not is_owner and not private.welcome_due(address) then return null; end if;
  insert into private.welcomes as w (email, tries, asked_at) values (address, 1, now())
    on conflict (email) do update set tries = w.tries + 1, asked_at = now()
    where w.asked_at is null or w.asked_at < now() - case when is_owner then interval '1 minute' else interval '10 minutes' end -- two pages open at once: one message
    returning email into booked;
  return case when booked is not null then jsonb_build_object('to', booked, 'sample', is_owner) end;
end $$;
create function public.welcome_sent() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if private.my_email() is null then raise exception 'not authorised' using errcode = '42501'; end if;
  update private.welcomes set sent_at = now() where email = private.my_email() and asked_at is not null;
end $$;

-- ---------- what the site learns
create or replace function public.access_me() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('allowed', private.my_role() is not null, 'owner', private.is_owner_in_person())
    || case when not private.session_ok() then '{"expired": true}'::jsonb else '{}' end
    || case when private.welcome_due(private.my_email()) then '{"welcome": true}'::jsonb else '{}' end
$$;
create or replace function public.access_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_owner_in_person() then raise exception 'owner only' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('email', m.email, 'owner', m.role = 'owner', 'addedAt', m.added_at,
    'seenAt', (select max(i.last_sign_in_at) from auth.identities i where lower(i.identity_data ->> 'email') = m.email and i.provider in ('github', 'google')),
    'welcomedAt', w.sent_at, 'welcomeFailed', coalesce(w.sent_at is null and w.asked_at < now() - interval '1 minute', false))
    order by m.role, m.email), '[]') from private.members m left join private.welcomes w on w.email = m.email);
end $$;

revoke all on function private.session_ok(), private.my_email(), private.welcome_due(text), public.welcome_claim(), public.welcome_sent() from public, anon, authenticated, service_role;
grant execute on function public.welcome_claim(), public.welcome_sent() to authenticated;
