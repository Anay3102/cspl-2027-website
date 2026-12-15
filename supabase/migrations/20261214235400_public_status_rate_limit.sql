begin;

create table if not exists public.registration_rate_limits (
  ip_hash text primary key,
  window_started_at timestamptz not null,
  attempt_count integer not null check (attempt_count > 0)
);

alter table public.registration_rate_limits enable row level security;
revoke all on public.registration_rate_limits from anon, authenticated;
grant all on public.registration_rate_limits to service_role;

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

commit;
