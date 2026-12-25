begin;

create or replace function smw_private.provision_profile()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  account_role text := new.raw_app_meta_data->>'smw_role';
begin
  if account_role in ('owner', 'staff') then
    if new.email is null or new.email !~ '^[0-9]{10}@smw[.]local$' then
      raise exception 'A shop account requires an internal phone login.';
    end if;
    insert into public.profiles (id, name, phone, role)
    values (new.id, btrim(new.raw_user_meta_data->>'name'), split_part(new.email, '@', 1), account_role)
    on conflict (id) do nothing;
  end if;
  return new;
end
$$;

-- Supabase Auth can attach admin-supplied role metadata after inserting the user.
create trigger smw_provision_profile_after_role_update
after update of raw_app_meta_data on auth.users
for each row
when ((old.raw_app_meta_data->>'smw_role') is distinct from (new.raw_app_meta_data->>'smw_role'))
execute function smw_private.provision_profile();

insert into public.profiles (id, name, phone, role)
select u.id, btrim(u.raw_user_meta_data->>'name'), split_part(u.email, '@', 1), u.raw_app_meta_data->>'smw_role'
from auth.users u
where u.raw_app_meta_data->>'smw_role' in ('owner', 'staff')
  and u.email ~ '^[0-9]{10}@smw[.]local$'
  and char_length(btrim(u.raw_user_meta_data->>'name')) between 1 and 80
on conflict (id) do nothing;

commit;
