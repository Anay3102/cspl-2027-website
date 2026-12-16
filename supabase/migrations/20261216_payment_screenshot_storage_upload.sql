begin;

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

commit;