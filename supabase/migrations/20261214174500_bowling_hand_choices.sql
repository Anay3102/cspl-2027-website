begin;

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
        pg_get_constraintdef(oid) ilike '%bowling_type%'
        or pg_get_constraintdef(oid) ilike '%bowling_arm%'
      )
  loop
    execute format('alter table public.registrations drop constraint %I', constraint_record.conname);
  end loop;
end;
$$;

alter table public.registrations
  add constraint registrations_bowling_type_check
    check (bowling_type in (
      'Right Hand', 'Left Hand', 'Nothing',
      'Fast', 'Fast Medium', 'Medium Pace', 'Off Spin', 'Leg Spin',
      'Left Arm Spin', 'Do not bowl'
    )),
  add constraint registrations_bowling_arm_check
    check (
      (bowling_type in ('Right Hand', 'Left Hand', 'Nothing') and bowling_arm = '')
      or (bowling_type = 'Do not bowl' and bowling_arm = '')
      or (bowling_type = 'Left Arm Spin' and bowling_arm = 'Left-arm')
      or (
        bowling_type not in ('Right Hand', 'Left Hand', 'Nothing', 'Do not bowl', 'Left Arm Spin')
        and bowling_arm in ('Right-arm', 'Left-arm')
      )
    );

commit;
