-- Mission Tracker, invitation message. The owner's page asks for one when an address is added, or again from the list.
-- The Edge Function "welcome" sends it with the owner's token: the address must be a reader of the access list.
create table private.invitations (
  email    text primary key references private.members (email) on delete cascade,
  asked_at timestamptz not null default now(),
  sent_at  timestamptz
);
alter table private.invitations enable row level security;
revoke all on private.invitations from public, anon, authenticated, service_role;

-- Books the message and gives its address, or null: not a reader of the list, or asked less than a minute ago.
create function public.invite_claim(address text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare booked text;
begin
  if not private.is_owner_in_person() then raise exception 'owner only' using errcode = '42501'; end if;
  insert into private.invitations as i (email) select m.email from private.members m where m.email = lower(btrim(address)) and m.role = 'reader'
    on conflict (email) do update set asked_at = now(), sent_at = null where i.asked_at < now() - interval '1 minute' or (i.sent_at is null and i.asked_at < now() - interval '15 seconds')
    returning email into booked;
  return case when booked is not null then jsonb_build_object('to', booked) end;
end $$;
create function public.invite_sent(address text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner_in_person() then raise exception 'owner only' using errcode = '42501'; end if;
  update private.invitations set sent_at = now() where email = lower(btrim(address));
end $$;

create or replace function public.access_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_owner_in_person() then raise exception 'owner only' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('email', m.email, 'owner', m.role = 'owner', 'addedAt', m.added_at,
    'seenAt', (select max(i.last_sign_in_at) from auth.identities i where lower(i.identity_data ->> 'email') = m.email and i.provider in ('github', 'google')),
    'invitedAt', v.sent_at, 'inviteFailed', v.email is not null and v.sent_at is null,
    'welcomedAt', w.sent_at, 'welcomeFailed', coalesce(w.sent_at is null and w.asked_at < now() - interval '1 minute', false))
    order by m.role, m.email), '[]') from private.members m left join private.welcomes w on w.email = m.email left join private.invitations v on v.email = m.email);
end $$;

revoke all on function public.invite_claim(text), public.invite_sent(text) from public, anon, authenticated, service_role;
grant execute on function public.invite_claim(text), public.invite_sent(text) to authenticated;
