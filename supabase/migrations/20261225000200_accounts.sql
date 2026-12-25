begin;

alter table public.profiles add column password_reset_started timestamptz;

create function smw_private.provision_profile() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  account_role text := new.raw_app_meta_data->>'smw_role';
begin
  if account_role in ('owner', 'staff') then
    if new.email !~ '^[0-9]{10}@smw[.]local$' then
      raise exception 'A shop account requires an internal phone login.';
    end if;
    insert into public.profiles (id, name, phone, role)
    values (new.id, btrim(new.raw_user_meta_data->>'name'), split_part(new.email, '@', 1), account_role);
  end if;
  return new;
end
$$;
create trigger smw_provision_profile after insert on auth.users
for each row execute function smw_private.provision_profile();

create table smw_private.registration_attempts (
  scope text not null,
  window_start timestamptz not null,
  attempts integer not null,
  primary key (scope, window_start)
);
alter table smw_private.registration_attempts enable row level security;

create function public.check_staff_registration(p_phone text, p_code text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  attempt_window timestamptz := date_bin('15 minutes', now(), timestamptz '2000-01-01 00:00:00+00');
  saved_hash text;
begin
  if p_phone is null or p_phone !~ '^[0-9]{10}$' or p_code is null or p_code !~ '^[!-~]{1,64}$' then
    return 'wrong_code';
  end if;

  delete from smw_private.registration_attempts where window_start < attempt_window - interval '1 day';

  insert into smw_private.registration_attempts as a values ('phone:' || p_phone, attempt_window, 1)
  on conflict (scope, window_start) do update set attempts = a.attempts + 1 where a.attempts < 5;
  if not found then return 'limited'; end if;

  insert into smw_private.registration_attempts as a values ('all', attempt_window, 1)
  on conflict (scope, window_start) do update set attempts = a.attempts + 1 where a.attempts < 90;
  if not found then return 'limited'; end if;

  select registration_code_hash into saved_hash from smw_private.settings;
  if saved_hash is not null and extensions.crypt(p_code, saved_hash) = saved_hash then
    return 'allowed';
  end if;
  return 'wrong_code';
end
$$;

create function public.change_registration_code(p_code text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform smw_private.require_actor(true);
  if p_code is null or p_code !~ '^[!-~]{12,64}$' then
    raise exception 'Use 12 to 64 letters, numbers or symbols without spaces.';
  end if;
  update smw_private.settings set registration_code_hash = extensions.crypt(p_code, extensions.gen_salt('bf', 10))
  where singleton;
end
$$;

create function public.set_staff_active(p_target uuid, p_active boolean) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform smw_private.require_actor(true);
  if p_active is null then raise exception 'Choose an account status.'; end if;
  update public.profiles set active = p_active, session_valid_after = clock_timestamp()
  where id = p_target and role = 'staff' and active is distinct from p_active;
  if not found and not exists (select 1 from public.profiles where id = p_target and role = 'staff') then
    raise exception 'Staff account not found.';
  end if;
end
$$;

create function public.begin_staff_password_reset(p_target uuid) returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare
  started timestamptz := clock_timestamp();
begin
  perform smw_private.require_actor(true);
  update public.profiles set password_reset_pending = true, password_reset_started = started,
    session_valid_after = started
  where id = p_target and role = 'staff'
    and (not password_reset_pending or password_reset_started < started - interval '2 minutes');
  if not found then raise exception 'Staff account not found or a reset is already in progress.'; end if;
  return started;
end
$$;

create function public.finish_staff_password_reset(p_target uuid, p_started timestamptz) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.profiles set password_reset_pending = false, password_reset_started = null,
    session_valid_after = clock_timestamp()
  where id = p_target and role = 'staff' and password_reset_started = p_started;
  if not found then raise exception 'Password reset could not be finalized.'; end if;
end
$$;

revoke execute on function smw_private.provision_profile() from public, anon, authenticated;
revoke all on function public.check_staff_registration(text, text), public.change_registration_code(text),
  public.set_staff_active(uuid, boolean), public.begin_staff_password_reset(uuid),
  public.finish_staff_password_reset(uuid, timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.check_staff_registration(text, text),
  public.finish_staff_password_reset(uuid, timestamptz) to service_role;
grant execute on function public.change_registration_code(text), public.set_staff_active(uuid, boolean),
  public.begin_staff_password_reset(uuid) to authenticated;

commit;
