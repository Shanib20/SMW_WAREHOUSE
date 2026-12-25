begin;

create table smw_private.import_batches (
  owner_id uuid not null references public.profiles(id),
  request_id uuid not null,
  row_count integer not null,
  primary key (owner_id, request_id)
);
alter table smw_private.import_batches enable row level security;

create function public.import_stock(p_rows jsonb, p_request uuid) returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  actor public.profiles := smw_private.require_actor(true);
  input record;
  item public.items;
  models text[];
  imported integer;
begin
  perform smw_private.lock_request(actor.id, p_request);
  select row_count into imported from smw_private.import_batches
  where owner_id = actor.id and request_id = p_request;
  if found then return imported; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then raise exception 'Choose a stock CSV file.'; end if;
  imported := jsonb_array_length(p_rows);
  if imported not between 1 and 500 then raise exception 'Import between 1 and 500 rows at a time.'; end if;

  perform 1 from public.boxes order by id for no key update;
  for input in select * from jsonb_to_recordset(p_rows)
    as row(box_id smallint, name text, compatible_models text[], quantity integer) loop
    if input.quantity is null or input.quantity < 0 then
      raise exception 'Each quantity must be a nonnegative whole number.';
    end if;
    models := smw_private.clean_models(input.name, input.compatible_models);
    if (smw_private.find_model(input.box_id, array_prepend(input.name, models))).id is not null then
      raise exception 'Model or compatible model already exists in box %: %', input.box_id, input.name;
    end if;
    insert into public.items (box_id, name, compatible_models, quantity, created_by)
    values (input.box_id, btrim(input.name), models, input.quantity, actor.id) returning * into item;
    perform smw_private.record_stock(item, actor, 'import', 0, gen_random_uuid());
  end loop;
  insert into smw_private.import_batches (owner_id, request_id, row_count) values (actor.id, p_request, imported);
  return imported;
end
$$;

revoke all on function public.import_stock(jsonb, uuid) from public, anon, authenticated;
grant execute on function public.import_stock(jsonb, uuid) to authenticated;

commit;
