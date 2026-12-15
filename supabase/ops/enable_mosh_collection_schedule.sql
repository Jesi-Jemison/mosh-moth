-- Run only after the deployed worker passes its byte-check pilot and full enabled-source run.
create extension if not exists pg_cron with schema pg_catalog;

create or replace function mosh_collection.sydney_cron_spec(after_at timestamptz)
returns text
language sql stable
set search_path = ''
as $$
  with sydney as (
    select after_at at time zone 'Australia/Sydney' as local_clock
  ), following as (
    select (local_clock::date + case when local_clock::time < time '07:00' then 0 else 1 end)
           + time '07:00' as local_next
    from sydney
  ), scheduled as (
    select (local_next at time zone 'Australia/Sydney') at time zone
           coalesce(nullif(current_setting('cron.timezone', true), ''), 'UTC') as cron_clock
    from following
  )
  select to_char(cron_clock, 'MI HH24 DD MM') || ' *' from scheduled;
$$;

create or replace function mosh_collection.run_daily()
returns void
language plpgsql
set search_path = ''
as $$
declare
  clock_at timestamptz := now();
  local_clock timestamp := clock_at at time zone 'Australia/Sydney';
  daily_key text := 'daily-' || to_char(local_clock, 'YYYY-MM-DD');
  schedule_id bigint;
begin
  select jobid into strict schedule_id
    from cron.job where jobname = 'mosh-moth-daily-collector' and username = current_user;
  -- Pin the next date as well as the hour. On a DST change this avoids running again
  -- one hour later on the same UTC date. Only this one cron job runs each day.
  perform cron.alter_job(schedule_id, schedule := mosh_collection.sydney_cron_spec(clock_at));
  if local_clock::time >= time '07:00' and local_clock::time < time '08:00' then
    begin
      perform mosh_collection.tick(clock_at);
    exception when others then
      insert into mosh_collection.runs (source_id, run_key, status, issues, started_at, finished_at)
        select id, daily_key, 'failed', jsonb_build_array('Daily dispatch failed; inspect Supabase Cron logs'),
               clock_at, clock_at
        from mosh_collection.sources where enabled
      on conflict (source_id, run_key) do nothing;
      raise warning 'Mosh Moth dispatch failed with SQLSTATE %', SQLSTATE;
    end;
  end if;
end;
$$;

revoke all on function mosh_collection.sydney_cron_spec(timestamptz),
  mosh_collection.run_daily() from public, anon, authenticated;

select cron.schedule(
  'mosh-moth-daily-collector',
  mosh_collection.sydney_cron_spec(now()),
  $job$select mosh_collection.run_daily();$job$
);
