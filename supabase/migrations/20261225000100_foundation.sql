begin;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create schema smw_private;
revoke all on schema smw_private from public, anon, authenticated;

create table public.profiles (
  id uuid primary key references auth.users(id),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  phone text not null unique check (phone ~ '^[0-9]{10}$'),
  role text not null check (role in ('owner', 'staff')),
  active boolean not null default true,
  session_valid_after timestamptz not null default '-infinity',
  password_reset_pending boolean not null default false,
  created_at timestamptz not null default now()
);

create unique index profiles_single_owner on public.profiles (role) where role = 'owner';

create table public.boxes (
  id smallint primary key,
  number smallint not null unique check (number between 1 and 5),
  name text not null
);

insert into public.boxes (id, number, name) values
  (1, 1, 'Samsung'),
  (2, 2, 'Redmi / Poco'),
  (3, 3, 'Oppo / Realme / Narzo'),
  (4, 4, 'OnePlus / iQOO / Infinix / Huawei'),
  (5, 5, 'Vivo');

create function smw_private.model_key(p_name text) returns text
language sql immutable strict set search_path = ''
as $$ select lower(regexp_replace(p_name, '[[:space:]]+', '', 'g')) $$;

create table public.items (
  id uuid primary key default gen_random_uuid(),
  box_id smallint not null references public.boxes(id),
  name text not null check (char_length(btrim(name)) between 1 and 100),
  name_key text generated always as (smw_private.model_key(name)) stored,
  compatible_models text[] not null default '{}' check (cardinality(compatible_models) <= 20),
  quantity integer not null default 0 check (quantity >= 0),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (box_id, name_key)
);

create table public.stock_log (
  id bigint generated always as identity primary key,
  item_id uuid not null references public.items(id),
  user_id uuid not null references public.profiles(id),
  action text not null check (action in ('create', 'increase', 'decrease', 'undo', 'edit', 'import')),
  change integer not null,
  old_qty integer not null check (old_qty >= 0),
  new_qty integer not null check (new_qty >= 0),
  undo_of bigint unique references public.stock_log(id),
  request_id uuid not null,
  actor_name text not null,
  model_name text not null,
  box_id smallint not null references public.boxes(id),
  previous_name text,
  previous_compatible_models text[],
  created_at timestamptz not null default clock_timestamp(),
  unique (user_id, request_id),
  check (change = new_qty - old_qty),
  check ((action = 'undo') = (undo_of is not null))
);

create index stock_log_item_id on public.stock_log (item_id, id desc);
create index stock_log_actor_date on public.stock_log (user_id, created_at desc, id desc);
create index stock_log_date on public.stock_log (created_at desc, id desc);

create table smw_private.settings (
  singleton boolean primary key default true check (singleton),
  registration_code_hash text
);
insert into smw_private.settings default values;

alter table public.profiles enable row level security;
alter table public.boxes enable row level security;
alter table public.items enable row level security;
alter table public.stock_log enable row level security;
alter table smw_private.settings enable row level security;

revoke all on public.profiles, public.boxes, public.items, public.stock_log from public, anon, authenticated, service_role;
revoke all on sequence public.stock_log_id_seq from public, anon, authenticated, service_role;
grant select (id, name, phone, role, active, created_at) on public.profiles to authenticated;
grant select on public.boxes, public.items, public.stock_log to authenticated;

create function smw_private.session_allows(p_profile public.profiles) returns boolean
language sql stable security definer set search_path = ''
as $$
  select p_profile.active and not p_profile.password_reset_pending and exists (
    select 1 from auth.sessions s
    where s.id::text = auth.jwt()->>'session_id'
      and s.user_id = p_profile.id and s.created_at >= p_profile.session_valid_after
  )
$$;

create function public.my_shop_role() returns text
language sql stable security definer set search_path = ''
as $$
  select p.role from public.profiles p
  where p.id = (select auth.uid()) and smw_private.session_allows(p)
$$;
revoke all on function public.my_shop_role() from public, anon, authenticated;
grant execute on function public.my_shop_role() to authenticated;

create policy "Active users read their profile and owners read staff"
on public.profiles for select to authenticated using (
  (select public.my_shop_role()) = 'owner'
  or (id = (select auth.uid()) and (select public.my_shop_role()) = 'staff')
);
create policy "Active users read boxes" on public.boxes for select to authenticated
using ((select public.my_shop_role()) is not null);
create policy "Active users read items" on public.items for select to authenticated
using ((select public.my_shop_role()) is not null);
create policy "Owners read the audit trail" on public.stock_log for select to authenticated
using ((select public.my_shop_role()) = 'owner');

create function smw_private.require_actor(p_owner boolean default false) returns public.profiles
language plpgsql security definer set search_path = ''
as $$
declare
  actor public.profiles;
begin
  select p.* into actor from public.profiles p where p.id = auth.uid() for share;
  if actor.id is null or not smw_private.session_allows(actor) or (p_owner and actor.role <> 'owner') then
    raise exception 'Your account does not have access to this action.' using errcode = '42501';
  end if;
  return actor;
end
$$;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.items, public.stock_log;
  end if;
end
$$;

revoke execute on all functions in schema smw_private from public, anon, authenticated;

commit;
