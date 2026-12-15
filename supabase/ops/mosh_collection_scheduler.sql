-- Install with the collector deployed and its invocation credential in Vault.
-- This file defines the runner without activating a recurring job.
create or replace function mosh_collection.tick(clock_at timestamptz default now())
returns integer
language plpgsql
set search_path = ''
as $$
declare
  local_clock timestamp := clock_at at time zone 'Australia/Sydney';
  daily_key text := 'daily-' || to_char(local_clock, 'YYYY-MM-DD');
  source_id_to_run text;
  dispatched integer := 0;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('mosh-collection:daily-schedule', 0)) then
    return 0;
  end if;

  -- Start one batch per Sydney date. Later ticks only recover that batch.
  if local_clock::time >= time '07:00' and local_clock::time < time '08:00' and
     not exists (select 1 from mosh_collection.runs where run_key = daily_key) then
    insert into mosh_collection.runs (source_id, run_key, started_at)
      select id, daily_key, clock_at from mosh_collection.sources where enabled
    on conflict do nothing;
  end if;

  -- Preserve the checkpoint and record an explicit failure if the batch stalls.
  update mosh_collection.runs
  set status = 'failed', finished_at = clock_at,
      issues = issues || jsonb_build_array('Daily collection exceeded its three-hour recovery window')
  where run_key like 'daily-%' and status in ('queued', 'running')
    and started_at <= clock_at - interval '3 hours'
    and coalesce(lease_until, '-infinity'::timestamptz) <= clock_at;

  for source_id_to_run in
    select r.source_id
    from mosh_collection.runs r join mosh_collection.sources s on s.id = r.source_id
    where r.run_key = daily_key and s.enabled and r.status in ('queued', 'running')
      and coalesce(r.retry_at, '-infinity'::timestamptz) <= clock_at
      and (r.lease_until is null or r.lease_until <= clock_at - interval '2 minutes')
      and not exists (
        select 1 from mosh_collection.runs active
        where active.source_id = r.source_id and active.lease_until > clock_at
      )
    order by s.priority, r.source_id
  loop
    if public.mosh_collection_dispatch(source_id_to_run, daily_key, true) is not null then
      dispatched := dispatched + 1;
    end if;
  end loop;

  return dispatched;
end;
$$;

revoke all on function mosh_collection.tick(timestamptz) from public, anon, authenticated;
