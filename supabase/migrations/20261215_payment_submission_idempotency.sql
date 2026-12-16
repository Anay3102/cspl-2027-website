begin;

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

  if current_status not in ('awaiting_payment', 'rejected') then
    raise exception 'Payment details have already been submitted or approved.'
      using errcode = 'P0001';
  end if;

  update public.registrations
  set payment_status = 'verification_pending',
      payment_screenshot_path = p_payment_screenshot_path,
      payment_confirmation_requested_at = now()
  where id = p_registration_ref;

  return 'verification_pending';
end;
$$;

revoke all on function public.request_payment_verification(uuid, text) from public;
grant execute on function public.request_payment_verification(uuid, text) to service_role;

commit;
