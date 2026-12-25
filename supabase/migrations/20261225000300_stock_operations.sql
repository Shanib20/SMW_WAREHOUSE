begin;

create function smw_private.clean_models(p_name text, p_models text[]) returns text[]
language plpgsql immutable set search_path = ''
as $$
declare
  cleaned text[];
begin
  if coalesce(char_length(btrim(p_name)), 0) not between 1 and 100 or smw_private.model_key(p_name) = '' then
    raise exception 'Enter a model name of 1 to 100 characters.';
  end if;
  if cardinality(p_models) > 20 or exists (
    select 1 from unnest(p_models) as m(model) where char_length(btrim(model)) > 100 or strpos(model, ';') > 0
  ) then
    raise exception 'Use up to 20 compatible model names, each up to 100 characters and separated by semicolons.';
  end if;
  select coalesce(array_agg(model order by first_position), '{}') into cleaned
  from (
    select distinct on (smw_private.model_key(model)) btrim(model) as model, position as first_position
    from unnest(p_models) with ordinality as models(model, position)
    where smw_private.model_key(model) not in ('', smw_private.model_key(p_name))
    order by smw_private.model_key(model), position
  ) unique_models;
  return cleaned;
end
$$;

create function smw_private.lock_box(p_box smallint) returns void
language plpgsql set search_path = ''
as $$
begin
  perform 1 from public.boxes where id = p_box for no key update;
  if not found then raise exception 'Choose a valid box.'; end if;
end
$$;

create function smw_private.lock_request(p_actor uuid, p_request uuid) returns void
language plpgsql set search_path = ''
as $$
begin
  if p_request is null then raise exception 'Missing request identifier. Reopen the form and try again.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_actor::text || ':' || p_request::text, 0));
end
$$;

create function smw_private.find_model(p_box smallint, p_models text[], p_exclude uuid default null)
returns public.items language sql stable set search_path = ''
as $$
  select i.* from public.items i
  where i.box_id = p_box and i.id is distinct from p_exclude
    and exists (
      select 1 from unnest(array_prepend(i.name, i.compatible_models)) x(model)
      join unnest(p_models) m(model) on smw_private.model_key(x.model) = smw_private.model_key(m.model)
    )
  order by i.id limit 1
$$;

create function smw_private.record_stock(
  p_item public.items, p_actor public.profiles, p_action text, p_old integer, p_request uuid,
  p_undo bigint default null, p_previous_name text default null, p_previous_models text[] default null
) returns jsonb language sql set search_path = ''
as $$
  insert into public.stock_log as entry
    (item_id, user_id, action, change, old_qty, new_qty, undo_of, request_id,
     actor_name, model_name, box_id, previous_name, previous_compatible_models)
  values (p_item.id, p_actor.id, p_action, p_item.quantity - p_old, p_old, p_item.quantity,
    p_undo, p_request, p_actor.name, p_item.name, p_item.box_id, p_previous_name, p_previous_models)
  returning to_jsonb(entry)
$$;

create function smw_private.shift_item(p_id uuid, p_change integer) returns public.items
language plpgsql set search_path = ''
as $$
declare
  item public.items;
  next_quantity bigint;
begin
  select * into item from public.items where id = p_id for update;
  if not found then raise exception 'This stock item was not found.'; end if;
  next_quantity := item.quantity::bigint + p_change;
  if next_quantity < 0 then raise exception 'There is not enough stock to complete this change.'; end if;
  if next_quantity > 2147483647 then raise exception 'The resulting quantity is too large.'; end if;
  update public.items set quantity = next_quantity where id = p_id returning * into item;
  return item;
end
$$;

create function public.add_stock(
  p_box smallint, p_name text, p_models text[], p_quantity integer, p_request uuid
) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  actor public.profiles := smw_private.require_actor();
  item public.items;
  prior jsonb;
  models text[] := smw_private.clean_models(p_name, p_models);
begin
  perform smw_private.lock_request(actor.id, p_request);
  select to_jsonb(l) into prior from public.stock_log l where user_id = actor.id and request_id = p_request;
  if found then return prior; end if;
  if p_quantity is null or p_quantity < 1 then raise exception 'Enter a positive whole number.'; end if;
  perform smw_private.lock_box(p_box);
  item := smw_private.find_model(p_box, array[p_name]);
  if item.id is not null then
    if exists (
      select 1 from unnest(models) m(model)
      where not exists (
        select 1 from unnest(array_prepend(item.name, item.compatible_models)) existing(model)
        where smw_private.model_key(existing.model) = smw_private.model_key(m.model)
      )
    ) then
      raise exception 'This item already exists. The owner can edit its compatible models in Manage.';
    end if;
    item := smw_private.shift_item(item.id, p_quantity);
    return smw_private.record_stock(item, actor, 'increase', item.quantity - p_quantity, p_request);
  end if;
  if (smw_private.find_model(p_box, models)).id is not null then
    raise exception 'A compatible model already belongs to another item in this box. Select that item or check the names.';
  end if;
  insert into public.items (box_id, name, compatible_models, quantity, created_by)
  values (p_box, btrim(p_name), models, p_quantity, actor.id) returning * into item;
  return smw_private.record_stock(item, actor, 'create', 0, p_request);
end
$$;

create function public.change_stock(p_item uuid, p_change integer, p_request uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor public.profiles := smw_private.require_actor();
  item public.items;
  prior jsonb;
begin
  perform smw_private.lock_request(actor.id, p_request);
  select to_jsonb(l) into prior from public.stock_log l where user_id = actor.id and request_id = p_request;
  if found then return prior; end if;
  if p_change is null or (p_change < 1 and p_change <> -1) then
    raise exception 'Add a positive quantity or decrease by one.';
  end if;
  item := smw_private.shift_item(p_item, p_change);
  return smw_private.record_stock(
    item, actor, case when p_change > 0 then 'increase' else 'decrease' end, item.quantity - p_change, p_request
  );
end
$$;

create function public.edit_item(p_item uuid, p_name text, p_models text[], p_request uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor public.profiles := smw_private.require_actor(true);
  before_item public.items;
  item public.items;
  prior jsonb;
  box smallint;
  models text[] := smw_private.clean_models(p_name, p_models);
begin
  perform smw_private.lock_request(actor.id, p_request);
  select to_jsonb(l) into prior from public.stock_log l where user_id = actor.id and request_id = p_request;
  if found then return prior; end if;
  select box_id into box from public.items where id = p_item;
  perform smw_private.lock_box(box);
  select * into before_item from public.items where id = p_item for update;
  if before_item.name = btrim(p_name) and before_item.compatible_models = models then
    raise exception 'Change the model name or compatible models before saving.';
  end if;
  if (smw_private.find_model(box, array_prepend(p_name, models), p_item)).id is not null then
    raise exception 'One of these names already belongs to another item in this box.';
  end if;
  update public.items set name = btrim(p_name), compatible_models = models where id = p_item returning * into item;
  return smw_private.record_stock(item, actor, 'edit', item.quantity, p_request, null,
    before_item.name, before_item.compatible_models);
end
$$;

create function public.undo_stock(p_log bigint, p_request uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor public.profiles := smw_private.require_actor();
  original public.stock_log;
  item public.items;
  prior jsonb;
  previous_quantity integer;
  current_name text;
  current_models text[];
begin
  perform smw_private.lock_request(actor.id, p_request);
  select to_jsonb(l) into prior from public.stock_log l where user_id = actor.id and request_id = p_request;
  if found then return prior; end if;
  select * into original from public.stock_log where id = p_log;
  if not found or (actor.role <> 'owner' and original.user_id <> actor.id) then
    raise exception 'You can only undo stock changes you made.' using errcode = '42501';
  end if;
  if original.action = 'undo' then raise exception 'An undo entry cannot be undone.'; end if;
  if original.action = 'edit' then perform smw_private.lock_box(original.box_id); end if;
  select * into item from public.items where id = original.item_id for update;
  if exists (select 1 from public.stock_log where undo_of = original.id) then
    raise exception 'This change has already been undone.';
  end if;
  previous_quantity := item.quantity;
  if original.action = 'edit' then
    if exists (select 1 from public.stock_log l where l.item_id = item.id and l.id > original.id and
        (l.action = 'edit' or l.previous_name is not null)) then
      raise exception 'The model details have changed since this edit.';
    end if;
    if (smw_private.find_model(item.box_id,
      array_prepend(original.previous_name, original.previous_compatible_models), item.id)).id is not null then
      raise exception 'A previous model name now belongs to another item.';
    end if;
    current_name := item.name;
    current_models := item.compatible_models;
    update public.items set name = original.previous_name, compatible_models = original.previous_compatible_models
    where id = item.id returning * into item;
    return smw_private.record_stock(item, actor, 'undo', previous_quantity, p_request, original.id, current_name, current_models);
  end if;
  if original.action in ('create', 'import') and exists (
    select 1 from public.stock_log where item_id = item.id and id > original.id and change <> 0
  ) then
    raise exception 'Other changes have been made to this item. Update its current stock instead.';
  end if;
  item := smw_private.shift_item(item.id, -original.change);
  return smw_private.record_stock(item, actor, 'undo', previous_quantity, p_request, original.id);
end
$$;

revoke execute on all functions in schema smw_private from public, anon, authenticated;
revoke all on function public.add_stock(smallint, text, text[], integer, uuid),
  public.change_stock(uuid, integer, uuid), public.edit_item(uuid, text, text[], uuid),
  public.undo_stock(bigint, uuid) from public, anon, authenticated;
grant execute on function public.add_stock(smallint, text, text[], integer, uuid),
  public.change_stock(uuid, integer, uuid), public.edit_item(uuid, text, text[], uuid),
  public.undo_stock(bigint, uuid) to authenticated;

commit;
