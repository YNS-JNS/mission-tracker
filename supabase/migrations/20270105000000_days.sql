-- Mission Tracker, list of the day. One row per day: the work chosen for that day, as links to Stories and sub-tasks that already exist.
--   Reading : the owner only, on the site or through the approved tool. A reader of the project gets no row, live or not.
--   Writing : the approved tool only, through public.pilot_day. A past day never changes.
--   Nothing of the project changes: the progress still comes from the Stories alone. The list is not in the backup, which others may be allowed to open.
create table public.days (
  day        date primary key,
  items      jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 5),
  updated_at timestamptz not null default now()
);
create function private.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$ select coalesce(private.my_role() = 'owner', false) $$;

alter table public.days enable row level security;
create policy "the owner reads" on public.days for select to authenticated using ((select private.is_owner()));
revoke all on public.days from public, anon, authenticated, service_role;
grant select on public.days to authenticated;

-- Writes the whole list of one day, today or tomorrow (the database counts in UTC). items: [{ "target", "note" }], in the order of the work.
-- Answers with `left`: what the day before had, is not finished, and is not in this list.
create function public.pilot_day(day date, items jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare it jsonb; p text[]; found_ jsonb; seen text[] := '{}'; today date := (now() at time zone 'utc')::date; before_ public.days;
begin
  if not private.is_pilot() then raise exception 'pilot only' using errcode = '42501'; end if;
  if day is null or day < today or day > today + 1 then raise exception 'the day must be today or tomorrow' using errcode = 'PT422'; end if;
  if coalesce(jsonb_typeof(items), '') <> 'array' or jsonb_array_length(items) > 5 then raise exception 'items must be a list of 5 at most' using errcode = 'PT422'; end if;
  for it in select value from jsonb_array_elements(items) loop
    if jsonb_typeof(it) <> 'object' or not private.has_only(it, array['target', 'note']) then raise exception 'an item is made of target and note' using errcode = 'PT422'; end if;
    if coalesce(it ->> 'target' !~ '^features/[A-Za-z0-9][A-Za-z0-9._-]{0,79}(/tasks/[A-Za-z0-9][A-Za-z0-9._-]{0,79})?$', true) then
      raise exception 'a target is features/ID or features/ID/tasks/ID' using errcode = 'PT422'; end if;
    if it ->> 'target' = any (seen) then raise exception '%: already in the list', it ->> 'target' using errcode = 'PT422'; end if;
    seen := seen || (it ->> 'target'); p := string_to_array(it ->> 'target', '/');
    select case when cardinality(p) = 2 then d.data else d.data #> p[3:4] end into found_ from public.documents d where d.collection = 'features' and d.id = p[2];
    if found_ is null then raise exception '%: does not exist', it ->> 'target' using errcode = 'PT404'; end if;
    if found_ ->> 'status' = 'terminee' and not exists (select 1 from public.days x where x.day = pilot_day.day and x.items @> jsonb_build_array(jsonb_build_object('target', it -> 'target'))) then
      raise exception '%: already finished', it ->> 'target' using errcode = 'PT422'; end if;
    if it ? 'note' and (coalesce(private.is_text(it -> 'note', 300), false) is false or it ->> 'note' ~ '\n') then
      raise exception '%: note must be one line of 300 characters at most', it ->> 'target' using errcode = 'PT422'; end if;
  end loop;
  insert into public.days as x (day, items) values (pilot_day.day, pilot_day.items)
    on conflict on constraint days_pkey do update set items = excluded.items, updated_at = now();
  select * into before_ from public.days x where x.day < pilot_day.day order by x.day desc limit 1;
  return jsonb_build_object('day', day, 'items', jsonb_array_length(items), 'left', (select coalesce(jsonb_agg(b.value -> 'target'), '[]')
    from jsonb_array_elements(coalesce(before_.items, '[]')) b, lateral (select string_to_array(b.value ->> 'target', '/') as q) k
    join public.documents d on d.collection = 'features' and d.id = k.q[2]
    where not b.value ->> 'target' = any (seen) and coalesce((case when cardinality(k.q) = 2 then d.data else d.data #> k.q[3:4] end) ->> 'status', '') <> 'terminee'));
end $$;

revoke all on function private.is_owner(), public.pilot_day(date, jsonb) from public, anon, authenticated, service_role;
grant execute on function private.is_owner(), public.pilot_day(date, jsonb) to authenticated;

-- ---------- live updates, filtered by the same reading rule
alter publication supabase_realtime add table public.days;
