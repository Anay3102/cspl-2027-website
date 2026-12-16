create extension if not exists pgcrypto;

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.is_cspl_admin()
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
    from public.admin_users
    where user_id = auth.uid()
  );
$$;

revoke all on function public.is_cspl_admin() from public;
grant execute on function public.is_cspl_admin() to authenticated;

create sequence if not exists public.cspl_registration_number_seq start with 1;

create table if not exists public.registrations (
  id uuid primary key default gen_random_uuid(),
  registration_id text unique,
  name text not null check (char_length(trim(name)) between 1 and 70),
  age integer not null check (age between 10 and 70),
  address text not null check (char_length(trim(address)) between 1 and 220),
  whatsapp text not null check (whatsapp ~ '^[6-9][0-9]{9}$'),
  role text not null check (role in ('Batter', 'Bowler', 'All-rounder', 'Wicketkeeper')),
  batting_hand text not null check (batting_hand in ('Right Hand', 'Left Hand')),
  bowling_type text not null check (bowling_type in ('Right Hand', 'Left Hand', 'Nothing')),
  bowling_arm text not null default '' check (bowling_arm = ''),
  kit_size text not null check (kit_size in ('XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL')),
  photo_path text not null check (photo_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'),
  photo_url text not null,
  payment_screenshot_path text check (
    payment_screenshot_path is null
    or payment_screenshot_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.](jpg|png|webp)$'
  ),
  payment_status text not null default 'awaiting_payment'
    check (payment_status in ('awaiting_payment', 'verification_pending', 'verified', 'rejected')),
  consent_accepted_at timestamptz not null default now(),
  registered_at timestamptz not null default now(),
  payment_confirmation_requested_at timestamptz,
  approved_at timestamptz,
  constraint registrations_payment_id_check check (
    (payment_status = 'verified' and registration_id is not null and approved_at is not null)
    or (payment_status <> 'verified' and registration_id is null and approved_at is null)
  ),
  check (photo_url like ('%/storage/v1/object/authenticated/player-photos/' || photo_path))
);

create unique index if not exists registrations_whatsapp_unique
  on public.registrations (whatsapp);
create index if not exists registrations_status_date_idx
  on public.registrations (payment_status, registered_at desc);

create table if not exists public.registration_rate_limits (
  ip_hash text primary key,
  window_started_at timestamptz not null,
  attempt_count integer not null check (attempt_count > 0)
);

create or replace function public.consume_public_registration_limit(p_ip_hash text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  attempts integer;
begin
  if p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid registration rate-limit key.';
  end if;

  insert into public.registration_rate_limits as rate_limit (ip_hash, window_started_at, attempt_count)
  values (p_ip_hash, now(), 1)
  on conflict (ip_hash) do update
  set window_started_at = case
        when rate_limit.window_started_at < now() - interval '1 hour' then now()
        else rate_limit.window_started_at
      end,
      attempt_count = case
        when rate_limit.window_started_at < now() - interval '1 hour' then 1
        else rate_limit.attempt_count + 1
      end
  returning attempt_count into attempts;

  return attempts <= 10;
end;
$$;

revoke all on function public.consume_public_registration_limit(text) from public;
grant execute on function public.consume_public_registration_limit(text) to service_role;

create or replace function public.consume_public_status_limit(p_ip_hash text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  attempts integer;
begin
  if p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid status rate-limit key.';
  end if;

  insert into public.registration_rate_limits as rate_limit (ip_hash, window_started_at, attempt_count)
  values (p_ip_hash, now(), 1)
  on conflict (ip_hash) do update
  set window_started_at = case
        when rate_limit.window_started_at < now() - interval '1 minute' then now()
        else rate_limit.window_started_at
      end,
      attempt_count = case
        when rate_limit.window_started_at < now() - interval '1 minute' then 1
        else rate_limit.attempt_count + 1
      end
  returning attempt_count into attempts;

  return attempts <= 120;
end;
$$;

revoke all on function public.consume_public_status_limit(text) from public;
grant execute on function public.consume_public_status_limit(text) to service_role;

alter table public.registration_rate_limits enable row level security;
revoke all on public.registration_rate_limits from anon, authenticated;
grant all on public.registration_rate_limits to service_role;

drop function if exists public.request_payment_verification(uuid);

create or replace function public.request_payment_verification(
  p_registration_ref uuid,
  p_payment_screenshot_path text
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_status text;
begin
  if p_payment_screenshot_path is null
    or p_payment_screenshot_path !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.](jpg|png|webp)$'
    or split_part(p_payment_screenshot_path, '/', 1) <> p_registration_ref::text then
    raise exception 'A valid payment screenshot is required.';
  end if;

  select payment_status into current_status
  from public.registrations
  where id = p_registration_ref
  for update;

  if not found then
    raise exception 'Registration was not found.' using errcode = 'P0002';
  end if;

  if current_status in ('awaiting_payment', 'rejected') then
    update public.registrations
    set payment_status = 'verification_pending',
        payment_screenshot_path = p_payment_screenshot_path,
        payment_confirmation_requested_at = now()
    where id = p_registration_ref;
  else
    raise exception 'Payment details have already been submitted or approved.'
      using errcode = 'P0001';
  end if;

  return 'verification_pending';
end;
$$;

revoke all on function public.request_payment_verification(uuid, text) from public;
grant execute on function public.request_payment_verification(uuid, text) to service_role;

alter table public.admin_users enable row level security;
alter table public.registrations enable row level security;

drop policy if exists "Admins can view registrations" on public.registrations;
create policy "Admins can view registrations"
  on public.registrations for select to authenticated
  using (public.is_cspl_admin());

grant select on public.registrations to authenticated;
revoke insert, update, delete on public.registrations from anon, authenticated;
grant select, insert, update, delete on public.registrations to service_role;
revoke all on public.admin_users from anon, authenticated;
grant all on public.registration_rate_limits to service_role;

create or replace function public.set_registration_payment_status(
  p_registration_id uuid,
  p_status text
)
returns table (id uuid, registration_id text, payment_status text, approved_at timestamptz)
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  current_record public.registrations%rowtype;
  next_registration_id text;
begin
  if not public.is_cspl_admin() then
    raise exception 'Administrator access is required.';
  end if;
  if p_status is null or p_status not in ('verified', 'rejected') then
    raise exception 'Payment status must be verified or rejected.';
  end if;

  select * into current_record
  from public.registrations
  where registrations.id = p_registration_id
  for update;

  if not found then
    raise exception 'Registration was not found.';
  end if;

  if p_status = 'verified' then
    if current_record.payment_status <> 'verified' then
      if current_record.payment_status <> 'verification_pending' then
        raise exception 'Payment confirmation is not pending verification.';
      end if;
      next_registration_id := 'CSPL27-' || lpad(nextval('public.cspl_registration_number_seq')::text, 6, '0');
      update public.registrations
      set payment_status = 'verified',
          registration_id = next_registration_id,
          approved_at = now()
      where registrations.id = p_registration_id;
    end if;
  elsif current_record.payment_status = 'verification_pending' then
    update public.registrations
    set payment_status = 'rejected',
        registration_id = null,
        approved_at = null
    where registrations.id = p_registration_id;
  elsif current_record.payment_status <> 'rejected' then
    raise exception 'Payment confirmation is not pending verification.';
  end if;

  return query
  select r.id, r.registration_id, r.payment_status, r.approved_at
  from public.registrations r
  where r.id = p_registration_id;
end;
$$;

revoke all on function public.set_registration_payment_status(uuid, text) from public;
grant execute on function public.set_registration_payment_status(uuid, text) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('player-photos', 'player-photos', false, 5242880, array['image/jpeg'])
on conflict (id) do update
set public = false,
    file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg'];

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'payment-screenshots',
  'payment-screenshots',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "Admins can view player photos" on storage.objects;
create policy "Admins can view player photos"
  on storage.objects for select to authenticated
  using (bucket_id = 'player-photos' and public.is_cspl_admin());

drop policy if exists "Admins can view payment screenshots" on storage.objects;
create policy "Admins can view payment screenshots"
  on storage.objects for select to authenticated
  using (bucket_id = 'payment-screenshots' and public.is_cspl_admin());

create or replace function public.can_upload_payment_screenshot(object_name text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    object_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.](jpg|png|webp)$'
    and exists (
      select 1
      from public.registrations r
      where r.id::text = split_part(object_name, '/', 1)
        and r.payment_status in ('awaiting_payment', 'rejected')
    );
$$;

revoke all on function public.can_upload_payment_screenshot(text) from public;
grant execute on function public.can_upload_payment_screenshot(text) to anon, authenticated, service_role;

drop policy if exists "Open registrations can upload payment screenshots" on storage.objects;
create policy "Open registrations can upload payment screenshots"
  on storage.objects for insert to anon, authenticated
  with check (
    bucket_id = 'payment-screenshots'
    and public.can_upload_payment_screenshot(name)
  );
