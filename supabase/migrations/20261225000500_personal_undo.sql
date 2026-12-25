begin;

create function public.my_stock_changes(p_start timestamptz, p_end timestamptz, p_offset integer)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(
    (to_jsonb(own) - 'request_id' - 'previous_name' - 'previous_compatible_models') ||
    jsonb_build_object('undone', exists (select 1 from public.stock_log reversal where reversal.undo_of = own.id))
    order by own.created_at desc, own.id desc
  ), '[]')
  from (
    select * from public.stock_log
    where user_id = (select auth.uid()) and (select public.my_shop_role()) is not null
      and (p_start is null or created_at >= p_start)
      and (p_end is null or created_at < p_end)
    order by created_at desc, id desc
    limit 30 offset greatest(0, p_offset)
  ) own
$$;

revoke all on function public.my_stock_changes(timestamptz, timestamptz, integer) from public, anon, authenticated;
grant execute on function public.my_stock_changes(timestamptz, timestamptz, integer) to authenticated;

commit;
