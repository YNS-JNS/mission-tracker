-- Dated comments.
--   An update can add a comment to an item. The database writes its date; a comment is never changed nor removed.
--   No table changes and no data is touched. The function below replaces the one of 20261231000000_clear_tracking.sql. Its rights stay as they were.

create or replace function public.pilot_write(operations jsonb, event jsonb default null, dry boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  op jsonb; t record; doc record; item jsonb; was jsonb; place text[]; fields jsonb; field record; proof jsonb; known text[];
  versions jsonb := '{}'; done jsonb := '[]'; result jsonb; finishes boolean := false; reopens boolean; needed text; at timestamptz; day text; event_id text; n integer := 1;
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
      if not private.has_only(op, array['do', 'target', 'version', 'set', 'proofs', 'reason', 'comment']) or coalesce(op ->> 'do', '') not in ('change', 'add') then
        raise exception 'an operation is made of do (change or add), target, version, set, proofs, reason and comment' using errcode = 'PT422'; end if;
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
      reopens := t.kind in ('feature', 'task') and coalesce(was ->> 'status' = 'terminee' and item ->> 'status' <> 'terminee', false);
      if reopens then -- the reason and the former end date stay on the item, whatever happens next
        if coalesce(private.is_text(op -> 'reason', 600), false) is false or (op ->> 'reason') ~ '\n' then raise exception '%: it is finished, a one-line reason is needed to reopen it', op ->> 'target' using errcode = 'PT422'; end if;
        if not coalesce(op -> 'set', '{}') ? 'finishedAt' then item := item - 'finishedAt'; end if;
        item := item || jsonb_build_object('reopened', coalesce(item -> 'reopened', '[]') || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
          'at', pg_catalog.to_char(now() at time zone 'utc', 'YYYY-MM-DD'), 'reason', op -> 'reason', 'finishedAt', was -> 'finishedAt'))));
      elsif op ? 'reason' then raise exception '%: a reason is only for reopening a finished feature or task', op ->> 'target' using errcode = 'PT422'; end if;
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
      if op ? 'comment' then -- dated by the database and added to the ones already there: no field gives access to that list
        if t.kind = 'state' or coalesce(private.is_text(op -> 'comment', 2000), false) is false then raise exception '%: a comment is a text of 2000 characters at most, on an item', op ->> 'target' using errcode = 'PT422'; end if;
        item := item || jsonb_build_object('comments', coalesce(item -> 'comments', '[]') || jsonb_build_array(jsonb_build_object('at', pg_catalog.to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'text', op -> 'comment')));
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
