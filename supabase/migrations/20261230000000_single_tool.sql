-- Mission Tracker as the only planning tool.
--   Adds what a planning spreadsheet offered and the project could not hold yet: lots, project rules, the missing statuses,
--   and new missions and milestones through the pilot. No table changes and no data is touched.
--   A gate is now open only when its conditions are 'franchie': 'remplie' everywhere means ready, and the owner still decides.
-- The functions below replace the ones of 20261229000000_pilot.sql. Their rights stay as they were.

create function private.is_milestones(v jsonb) returns boolean
language sql stable set search_path = '' as $$
  select case when jsonb_typeof(v) = 'array' then jsonb_array_length(v) between 1 and 30
    and (select count(distinct m ->> 'label') from jsonb_array_elements(v) m) = jsonb_array_length(v)
    and not exists (select 1 from jsonb_array_elements(v) m where not (private.has_only(m, array['date', 'label', 'done'])
      and coalesce(private.is_day(m -> 'date', false), false) and coalesce(private.is_text(m -> 'label', 120), false) and coalesce(jsonb_typeof(m -> 'done') = 'boolean', false))) else false end
$$;
revoke all on function private.is_milestones(jsonb) from public, anon, authenticated, service_role;

create or replace function private.pilot_fields(kind text) returns jsonb
language sql immutable set search_path = '' as $$
  select case kind
    when 'mission' then '{"title":"line","short":"line","objective":"text","waiting":"line","remaining":"text","startedAt":"past","finishedAt":"past",
      "targetStart":"day","targetEnd":"day","targetSource":["estimation","classeur"],"blocked":"blocked","deps":"ids"}'
    when 'task' then '{"title":"line","status":["a_faire","prete","en_cours","a_valider","terminee"],"priority":["haute","normale"],"summary":"line",
      "description":"text","acceptance":"text","notes":"text","startedAt":"past","finishedAt":"past","targetStart":"day","targetEnd":"day",
      "targetSource":["estimation","classeur"],"blocked":"blocked","deps":"ids","testIds":"ids","lot":"line","ownerRole":"line","references":"line"}'
    when 'decision' then '{"title":"line","status":["a_decider","non_arbitree","a_realiser","en_cours","peut_attendre","decidee","realisee"],"dueDate":"day","dueText":"line",
      "decidedAt":"past","ownerRole":"line","lots":"line","notes":"text","unlocks":"line","unlockIds":"ids","gateIds":"ids","gateText":"line","actionTitle":"line",
      "actionStatus":["a_decider","a_realiser","en_cours","peut_attendre","decidee","realisee"],"actionDescription":"text","actionNotes":"text","actionDoneAt":"past"}'
    when 'condition' then '{"title":"line","status":["a_remplir","en_cours","bloquee","remplie","franchie"],"ownerRole":"line","notes":"text","targetDate":"day","actualDate":"past","expectedProof":"line","links":"ids"}'
    when 'test' then '{"title":"line","level":"line","status":["specifie","implemente","execute","reussi","echoue"],"lots":"line","notes":"text","criteria":"line",
      "implementedAt":"past","executedAt":"past","result":"line","proof":"text"}'
    when 'risk' then '{"title":"line","probability":"scale","impact":"scale","mitigation":"text","ownerRole":"line","status":["ouvert","surveille","survenu","ferme"],"notes":"text","links":"ids"}'
    when 'lot' then '{"title":"line","plannedStart":"day","plannedEnd":"day","plannedText":"line","notes":"text"}'
    when 'rule' then '{"title":"line","text":"text"}'
    when 'state' then '{"sheet":"sheet","milestones":"milestones"}'
  end::jsonb
$$;

create or replace function private.check_value(target text, field text, rule jsonb, v jsonb) returns void
language plpgsql stable set search_path = '' as $$
declare ok boolean; kind text := rule #>> '{}';
begin
  if rule is null then raise exception '%: % cannot be written', target, field using errcode = 'PT422'; end if;
  if jsonb_typeof(rule) = 'array' then ok := jsonb_typeof(v) = 'string' and rule @> v;
  else ok := case kind
    when 'line'  then private.is_text(v, 600) and (v #>> '{}') !~ '\n'
    when 'text'  then private.is_text(v, 4000)
    when 'day'   then private.is_day(v, false)
    when 'past'  then private.is_day(v, true) -- something that happened: never in the future
    when 'ids'   then private.is_ids(v)
    when 'scale' then v in ('1', '2', '3')
    when 'blocked' then private.has_only(v, array['reason', 'by', 'since']) and coalesce(private.is_text(v -> 'reason', 600), false)
      and (not v ? 'by' or private.is_ids(v -> 'by')) and (not v ? 'since' or private.is_day(v -> 'since', true))
    when 'sheet' then private.has_only(v, array['done', 'total', 'at']) and coalesce((v ->> 'done') ~ '^\d{1,4}$' and (v ->> 'total') ~ '^\d{1,4}$'
      and jsonb_typeof(v -> 'done') = 'number' and jsonb_typeof(v -> 'total') = 'number' and (v ->> 'done')::int <= (v ->> 'total')::int
      and private.instant(v ->> 'at') is not null, false)
    when 'milestones' then private.is_milestones(v)
  end; end if;
  if ok is not true then raise exception '%: the value of % is not valid', target, field using errcode = 'PT422', hint = 'Expected: ' || rule::text; end if;
end $$;

create or replace function private.pilot_target(target text, out collection text, out id text, out place text[], out kind text)
language plpgsql immutable set search_path = '' as $$
declare p text[] := string_to_array(target, '/'); part text;
begin
  foreach part in array coalesce(p, '{}') loop
    if part !~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$' then p := null; exit; end if;
  end loop;
  collection := p[1]; id := p[2]; place := p[3:];
  kind := case
    when cardinality(p) = 2 and p[1] = 'missions' then 'mission'
    when cardinality(p) = 2 and p[1] = 'features' then 'feature'
    when cardinality(p) = 4 and p[1] = 'features' and p[3] = 'tasks' then 'task'
    when cardinality(p) = 4 and p[1:3] = array['registers', 'decisions', 'items'] then 'decision'
    when cardinality(p) = 4 and p[1:3] = array['registers', 'tests', 'items'] then 'test'
    when cardinality(p) = 4 and p[1:3] = array['registers', 'risks', 'items'] then 'risk'
    when cardinality(p) = 4 and p[1:3] = array['registers', 'lots', 'items'] then 'lot'
    when cardinality(p) = 4 and p[1:3] = array['registers', 'rules', 'items'] then 'rule'
    when cardinality(p) = 6 and p[1:3] = array['registers', 'gates', 'items'] and p[5] = 'conditions' then 'condition'
    when p = array['meta', 'state'] then 'state' end;
  if kind is null then raise exception 'this target cannot be written: %', left(coalesce(target, 'none'), 120) using errcode = 'PT422'; end if;
end $$;

create or replace function private.gaps() returns setof text
language sql stable set search_path = '' as $$
  with docs as (select d.collection, d.id, d.data from public.documents d where d.collection in ('missions', 'features', 'registers')),
  features as (select d.id, 'features/' || d.id as target, d.data from docs d where d.collection = 'features'),
  tasks as (select f.id as feature, t.key as id, f.target || '/tasks/' || t.key as target, t.value as data from features f, jsonb_each(coalesce(f.data -> 'tasks', '{}')) t),
  work as (select target, data from features union all select target, data from tasks),
  items as (select d.id as register, i.key as id, 'registers/' || d.id || '/items/' || i.key as target, i.value as data
    from docs d, jsonb_each(coalesce(d.data -> 'items', '{}')) i where d.collection = 'registers'),
  conditions as (select c.key as id, i.id as gate, i.target || '/conditions/' || c.key as target, c.value as data
    from items i, jsonb_each(coalesce(i.data -> 'conditions', '{}')) c where i.register = 'gates'),
  known as (select id from docs where collection <> 'registers' union select id from tasks union select id from items union select id from conditions union select data ->> 'lot' from work where data ? 'lot'),
  named as (
    select w.target, l.field, r.value as id from (select target, data from work union all select 'missions/' || id, data from docs where collection = 'missions') w,
      lateral (values ('deps', w.data -> 'deps'), ('testIds', w.data -> 'testIds'), ('blocked', w.data -> 'blocked' -> 'by')) l(field, ids),
      lateral jsonb_array_elements_text(case when jsonb_typeof(l.ids) = 'array' then l.ids else '[]' end) r(value))
  select target || ': finished, it needs its date and a proof' from work where private.missing_proof(data)
  union all select target || ': finished, it cannot stay blocked' from work where data ->> 'status' = 'terminee' and data ? 'blocked'
  union all select target || ': it has an end date but is not finished' from work where data ->> 'status' <> 'terminee' and data ? 'finishedAt'
  union all select target || ': it ends before it starts' from work where data ->> 'finishedAt' < data ->> 'startedAt'
  union all select f.target || ': finished, but this task is not: ' || t.id from features f join tasks t on t.feature = f.id where f.data ->> 'status' = 'terminee' and t.data ->> 'status' <> 'terminee'
  union all select f.target || ': its mission does not exist' from features f where not exists (select 1 from docs m where m.collection = 'missions' and m.id = f.data ->> 'mission')
  union all select 'missions/' || m.id || ': finished, but this feature is not: ' || f.id from docs m join features f on f.data ->> 'mission' = m.id
    where m.collection = 'missions' and m.data ? 'finishedAt' and f.data ->> 'status' <> 'terminee'
  union all select 'missions/' || m.id || ': finished, it cannot stay blocked' from docs m where m.collection = 'missions' and m.data ? 'finishedAt' and m.data ? 'blocked'
  union all select 'missions/' || m.id || ': it ends before it starts' from docs m where m.collection = 'missions' and m.data ->> 'finishedAt' < m.data ->> 'startedAt'
  union all select target || ': decided or done, it needs its date' from items where register = 'decisions' and data ->> 'status' in ('decidee', 'realisee') and not data ? 'decidedAt'
  union all select target || ': its action is done, it needs its date' from items where register = 'decisions' and data ->> 'actionStatus' = 'realisee' and not data ? 'actionDoneAt'
  union all select target || ': passed, it needs its date and its proof' from items where register = 'tests' and data ->> 'status' = 'reussi' and not (data ? 'executedAt' and data ? 'proof')
  union all select target || ': met, it needs its date' from conditions where data ->> 'status' in ('remplie', 'franchie') and not data ? 'actualDate'
  union all select target || ': its gate is not open, other conditions are not met' from conditions c where data ->> 'status' = 'franchie'
    and exists (select 1 from conditions o where o.gate = c.gate and o.data ->> 'status' not in ('remplie', 'franchie'))
  union all select n.target || ': ' || n.field || ' names something unknown: ' || n.id from named n where not exists (select 1 from known k where k.id = n.id)
$$;

create or replace function public.pilot_write(operations jsonb, event jsonb default null, dry boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  op jsonb; t record; doc record; item jsonb; was jsonb; place text[]; fields jsonb; field record; proof jsonb; known text[];
  versions jsonb := '{}'; done jsonb := '[]'; result jsonb; finishes boolean := false; needed text; at timestamptz; day text; event_id text; n integer := 1;
begin
  if not private.is_pilot() then raise exception 'pilot only' using errcode = '42501'; end if;
  if dry is null then raise exception 'say whether this is a trial' using errcode = 'PT422'; end if;
  operations := coalesce(operations, '[]'); event := nullif(event, 'null');
  if jsonb_typeof(operations) <> 'array' or jsonb_array_length(operations) > 50 or octet_length(operations::text) > 200000 then
    raise exception 'operations must be a list of 50 at most' using errcode = 'PT422'; end if;
  if jsonb_array_length(operations) = 0 and event is null then raise exception 'nothing to write' using errcode = 'PT422'; end if;

  begin -- everything below is undone together after an error, or after a trial
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('mission-tracker.pilot')); -- one update at a time
    perform pg_catalog.set_config('tracker.writer', 'pilot', true);
    known := array(select private.gaps());

    for op in select value from jsonb_array_elements(operations) loop
      if not private.has_only(op, array['do', 'target', 'version', 'set', 'proofs']) or coalesce(op ->> 'do', '') not in ('change', 'add') then
        raise exception 'an operation is made of do (change or add), target, version, set and proofs' using errcode = 'PT422'; end if;
      select * into t from private.pilot_target(op ->> 'target');
      if op ->> 'do' = 'add' and t.kind = 'state' then raise exception '%: cannot be added', op ->> 'target' using errcode = 'PT422'; end if;
      if op ? 'set' and jsonb_typeof(op -> 'set') <> 'object' then raise exception '%: set must be an object', op ->> 'target' using errcode = 'PT422'; end if;
      place := t.place;

      select d.data, d.version into doc from public.documents d where d.collection = t.collection and d.id = t.id for update;
      if t.kind in ('feature', 'mission') and op ->> 'do' = 'add' then
        if found then raise exception '%: already exists', op ->> 'target' using errcode = 'PT409'; end if;
        was := null; item := jsonb_build_object('order', (select coalesce(max((d.data ->> 'order')::numeric), 0) + 1 from public.documents d where d.collection = t.collection));
      else
        if not found then raise exception '%: does not exist', op ->> 'target' using errcode = 'PT404'; end if;
        if not versions ? (t.collection || '/' || t.id) then versions := versions || jsonb_build_object(t.collection || '/' || t.id, doc.version); end if;
        if op ->> 'do' = 'change' and (op -> 'version') is distinct from versions -> (t.collection || '/' || t.id) then
          raise exception '%: changed since it was read, read it again', op ->> 'target' using errcode = 'PT409', hint = 'Current version: ' || (versions ->> (t.collection || '/' || t.id)); end if;
        was := case when cardinality(place) = 0 then doc.data else doc.data #> place end;
        if op ->> 'do' = 'add' then
          if was is not null then raise exception '%: already exists', op ->> 'target' using errcode = 'PT409'; end if;
          if t.kind = 'task' and not doc.data ? 'tasks' then doc.data := doc.data || '{"tasks": {}}'; end if;
          if doc.data #> place[:cardinality(place) - 1] is null then raise exception '%: its parent does not exist', op ->> 'target' using errcode = 'PT404'; end if;
          item := jsonb_build_object('order', (select coalesce(max((e.value ->> 'order')::numeric), 0) + 1 from jsonb_each(doc.data #> place[:cardinality(place) - 1]) e));
        elsif was is null then raise exception '%: does not exist', op ->> 'target' using errcode = 'PT404';
        else item := was; end if;
      end if;

      fields := private.pilot_fields(case t.kind when 'feature' then 'task' else t.kind end);
      if t.kind = 'feature' then fields := fields || '{"sheetGap": "line"}'; if was is null then fields := fields || '{"mission": "line"}'; end if; end if;
      if t.kind = 'mission' and was is null then fields := fields || '{"size": "scale"}'; end if; -- the size sets the weight in the progress: chosen once
      for field in select key, value from jsonb_each(coalesce(op -> 'set', '{}')) loop
        if field.value = 'null' then
          if not fields ? field.key or field.key in ('title', 'status', 'probability', 'impact', 'sheet', 'milestones', 'text') then raise exception '%: % cannot be removed', op ->> 'target', field.key using errcode = 'PT422'; end if;
          item := item - field.key;
        else perform private.check_value(op ->> 'target', field.key, fields -> field.key, field.value); item := item || jsonb_build_object(field.key, field.value); end if;
      end loop;
      if t.kind = 'state' and exists (select 1 from jsonb_array_elements(coalesce(was -> 'milestones', '[]')) m
        where not exists (select 1 from jsonb_array_elements(coalesce(item -> 'milestones', '[]')) k where k -> 'label' = m -> 'label')) then
        raise exception '%: a milestone cannot be removed or renamed', op ->> 'target' using errcode = 'PT422'; end if;
      if op ? 'proofs' then -- added to the ones already there, never in their place
        if t.kind not in ('feature', 'task') or jsonb_typeof(op -> 'proofs') <> 'array' or jsonb_array_length(op -> 'proofs') not between 1 and 20 then raise exception '%: proofs is a list, for a feature or a task', op ->> 'target' using errcode = 'PT422'; end if;
        for proof in select value from jsonb_array_elements(op -> 'proofs') loop
          if not private.has_only(proof, array['type', 'ref', 'date', 'note']) or coalesce(proof ->> 'type', '') not in ('pr', 'commit', 'test', 'validation')
            or coalesce(private.is_text(proof -> 'ref', 300), false) is false or (proof ? 'date' and not private.is_day(proof -> 'date', true)) or (proof ? 'note' and not private.is_text(proof -> 'note', 600)) then
            raise exception '%: a proof is made of type (pr, commit, test, validation), ref, date and note', op ->> 'target' using errcode = 'PT422'; end if;
          if coalesce(item -> 'proofs', '[]') @> jsonb_build_array(jsonb_build_object('type', proof -> 'type', 'ref', proof -> 'ref')) then raise exception '%: this proof is already there: %', op ->> 'target', proof ->> 'ref' using errcode = 'PT409'; end if;
          item := item || jsonb_build_object('proofs', coalesce(item -> 'proofs', '[]') || jsonb_build_array(proof));
        end loop;
      end if;
      if was is null then
        foreach needed in array (case t.kind when 'feature' then '{title,status,mission}' when 'mission' then '{title,size}' when 'lot' then '{title}' when 'rule' then '{title,text}'
          when 'risk' then '{title,status,probability,impact}' else '{title,status}' end)::text[] loop
          if not item ? needed then raise exception '%: % is needed', op ->> 'target', needed using errcode = 'PT422'; end if;
        end loop;
      end if;
      if item = was then raise exception '%: nothing changes', op ->> 'target' using errcode = 'PT422'; end if;
      finishes := finishes or (item ->> 'status' in ('terminee', 'decidee', 'realisee', 'remplie', 'franchie', 'reussi') and item ->> 'status' is distinct from was ->> 'status')
        or (t.kind = 'mission' and item ? 'finishedAt' and not coalesce(was, '{}') ? 'finishedAt');

      if t.kind in ('feature', 'mission') and was is null then insert into public.documents (collection, id, data) values (t.collection, t.id, item);
      else update public.documents d set data = case when cardinality(place) = 0 then item else jsonb_set(doc.data, place, item) end where d.collection = t.collection and d.id = t.id; end if;
      done := done || jsonb_build_object('do', op -> 'do', 'target', op -> 'target', 'changes', (
        select coalesce(jsonb_object_agg(k, jsonb_build_object('from', was -> k, 'to', item -> k)), '{}')
        from (select jsonb_object_keys(item) union select jsonb_object_keys(coalesce(was, '{}'))) x(k) where was -> k is distinct from item -> k));
    end loop;

    if event is null then
      if finishes then raise exception 'something becomes finished: the event for the history is needed' using errcode = 'PT422'; end if;
    else
      at := case when event ? 'at' then private.instant(event ->> 'at') else pg_catalog.date_trunc('second', now()) end;
      if not private.has_only(event, array['kind', 'text', 'mission', 'item', 'at']) or coalesce(event ->> 'kind', '') not in ('terminee', 'validee', 'decision', 'demarree', 'bloquee', 'debloquee')
        or coalesce(private.is_text(event -> 'text', 300), false) is false or (event ->> 'text') ~ '\n' or at is null then
        raise exception 'the event needs its kind and a one-line text, and a moment that is not in the future' using errcode = 'PT422'; end if;
      if event ? 'mission' and not exists (select 1 from public.documents d where d.collection = 'missions' and d.id = event ->> 'mission') then raise exception 'the event names an unknown mission' using errcode = 'PT422'; end if;
      if event ? 'item' and not private.is_ids(jsonb_build_array(event -> 'item')) then raise exception 'the event names an item that is not valid' using errcode = 'PT422'; end if;
      day := pg_catalog.to_char(at at time zone 'utc', 'YYYY-MM-DD');
      if exists (select 1 from public.documents d where d.collection = 'history' and d.data ->> 'at' like day || '%' and d.data ->> 'kind' = event ->> 'kind'
        and d.data ->> 'text' = event ->> 'text' and d.data ->> 'item' is not distinct from event ->> 'item') then raise exception 'this event is already in the history' using errcode = 'PT409'; end if;
      event := event || jsonb_build_object('at', pg_catalog.to_char(at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'));
      event_id := 'h-' || pg_catalog.to_char(at at time zone 'utc', 'YYYYMMDD"T"HH24MI');
      while exists (select 1 from public.documents d where d.collection = 'history' and d.id = event_id || case when n > 1 then '-' || n else '' end) loop n := n + 1; end loop;
      if n > 1 then event_id := event_id || '-' || n; end if;
      insert into public.documents (collection, id, data) values ('history', event_id, event);
      done := done || jsonb_build_object('do', 'add', 'target', 'history/' || event_id, 'changes', event);
    end if;

    select string_agg(g, '; ') into needed from (select g from private.gaps() g where g <> all (known) order by g limit 10) x;
    if needed is not null then raise exception '%', needed using errcode = 'PT422'; end if;
    result := jsonb_build_object('written', not dry, 'operations', done, 'versions', (
      select coalesce(jsonb_object_agg(d.collection || '/' || d.id, d.version), '{}') from public.documents d
      where d.collection || '/' || d.id in (select (private.pilot_target(o ->> 'target')).collection || '/' || (private.pilot_target(o ->> 'target')).id from jsonb_array_elements(operations) o)));
    if dry then raise exception using errcode = 'TRIAL'; end if;
  exception when sqlstate 'TRIAL' then
    return result - 'versions';
  end;
  return result;
end $$;
