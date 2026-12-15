begin;

alter table public.registrations
  add column if not exists payment_confirmation_requested_at timestamptz;

do $$
declare
  constraint_record record;
begin
  for constraint_record in
    select conname
    from pg_constraint
    where conrelid = 'public.registrations'::regclass
      and contype = 'c'
      and (
        pg_get_constraintdef(oid) ilike '%payment_status%'
        or pg_get_constraintdef(oid) ilike '%registration_id%'
      )
  loop
    execute format('alter table public.registrations drop constraint %I', constraint_record.conname);
  end loop;
end;
$$;

update public.registrations
set payment_status = case payment_status
      when 'pending' then 'verification_pending'
      when 'approved' then 'verified'
      else payment_status
    end,
payment_confirmation_requested_at = case
  when payment_status in ('pending', 'approved', 'rejected')
    then coalesce(payment_confirmation_requested_at, registered_at)
  else payment_confirmation_requested_at
end;

alter table public.registrations
  alter column payment_status set default 'awaiting_payment';

alter table public.registrations
  add constraint registrations_payment_status_check
    check (payment_status in ('awaiting_payment', 'verification_pending', 'verified', 'rejected')),
  add constraint registrations_payment_id_check
    check (
      (payment_status = 'verified' and registration_id is not null and approved_at is not null)
      or (payment_status <> 'verified' and registration_id is null and approved_at is null)
    );

drop index if exists public.registrations_utr_unique;
alter table public.registrations drop column if exists utr;

commit;
