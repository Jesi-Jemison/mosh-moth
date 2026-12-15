begin;

create schema mosh_feed_private;
revoke all on schema mosh_feed_private from public, anon, authenticated;

create table mosh_feed_private.subscriptions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  token_hash bytea not null unique,
  kind text not null check (kind in ('concerts', 'busy')),
  entries jsonb not null,
  revision integer not null default 1,
  updated_at timestamptz not null default statement_timestamp(),
  expires_at timestamptz not null default (statement_timestamp() + interval '180 days'),
  revoked_at timestamptz
);
create index subscriptions_owner_idx on mosh_feed_private.subscriptions(owner_id);
alter table mosh_feed_private.subscriptions enable row level security;
revoke all on mosh_feed_private.subscriptions from public, anon, authenticated;

-- A snapshot is a deliberately selected public projection, never a vault row.
create function mosh_feed_private.validate_entries(p_kind text, p_entries jsonb)
returns void language plpgsql set search_path = '' as $$
declare
  item jsonb;
  allowed text[];
begin
  if p_kind is null or p_kind not in ('concerts', 'busy')
     or pg_catalog.jsonb_typeof(p_entries) is distinct from 'array' then
    raise exception 'Invalid calendar snapshot' using errcode = '22023';
  end if;
  if pg_catalog.jsonb_array_length(p_entries) > 500 or pg_catalog.octet_length(p_entries::text) > 600000 then
    raise exception 'Calendar snapshot exceeds its size limit' using errcode = '22023';
  end if;
  allowed := case when p_kind = 'busy'
    then array['id','title','date','endDate','start','finish','busy','status']
    else array['id','title','date','start','venue','city','address','supports','tour','genre','status']
  end;
  for item in select value from pg_catalog.jsonb_array_elements(p_entries) loop
    if pg_catalog.jsonb_typeof(item) <> 'object' then
      raise exception 'Invalid calendar entry' using errcode = '22023';
    end if;
    if item->>'id' is null or item->>'id' !~ '^[a-zA-Z0-9._~%+-]{1,160}@moshmoth[.]local$'
       or nullif(pg_catalog.btrim(item->>'title'), '') is null
       or item->>'date' is null or item->>'date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or item->>'status' is null or item->>'status' not in ('scheduled','cancelled')
       or exists (select 1 from pg_catalog.jsonb_each(item) as field
                  where field.key <> all (allowed) or
                  (field.key <> 'busy' and (pg_catalog.jsonb_typeof(field.value) <> 'string'
                    or pg_catalog.length(field.value #>> '{}') > 800)))
       or (p_kind = 'busy' and (item->>'title' <> 'Unavailable' or item->'busy' is distinct from 'true'::jsonb)) then
      raise exception 'Invalid calendar entry' using errcode = '22023';
    end if;
    perform (item->>'date')::date;
    if item ? 'endDate' then
      if item->>'endDate' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
         or (item->>'endDate')::date < (item->>'date')::date then
        raise exception 'Invalid calendar end date' using errcode = '22023';
      end if;
    end if;
    if (item->>'start' <> '' and (item->>'start' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{3})?Z$'
        or (item->>'start')::timestamptz is null))
       or (item->>'finish' <> '' and
         (item->>'finish' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{3})?Z$'
          or nullif(item->>'start','') is null
          or (item->>'finish')::timestamptz <= (item->>'start')::timestamptz)) then
      raise exception 'Invalid calendar time' using errcode = '22023';
    end if;
  end loop;
  if (select pg_catalog.count(distinct entry->>'id') from pg_catalog.jsonb_array_elements(p_entries) entry)
     <> pg_catalog.jsonb_array_length(p_entries) then
    raise exception 'Calendar entry IDs must be unique' using errcode = '22023';
  end if;
end;
$$;

-- Guest capability is returned only at creation. Its digest is stored.
create function public.mosh_feed_create(p_kind text, p_entries jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  guest_token text;
  result_id uuid;
begin
  if actor is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  perform mosh_feed_private.validate_entries(p_kind, p_entries);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text, 0));
  if (select pg_catalog.count(*) from mosh_feed_private.subscriptions f
      where f.owner_id = actor and f.revoked_at is null and f.expires_at > statement_timestamp()) >= 20 then
    raise exception 'Active calendar limit reached' using errcode = '22023';
  end if;
  guest_token := pg_catalog.replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into mosh_feed_private.subscriptions(owner_id, token_hash, kind, entries)
    values(actor, pg_catalog.sha256(pg_catalog.convert_to(guest_token, 'UTF8')), p_kind, p_entries)
    returning id into result_id;
  return pg_catalog.jsonb_build_object('id', result_id, 'token', guest_token, 'revision', 1);
end;
$$;

create function public.mosh_feed_list()
returns table(id uuid, kind text, revision integer, updated_at timestamptz, expires_at timestamptz, revoked_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select f.id, f.kind, f.revision, f.updated_at, f.expires_at, f.revoked_at
    from mosh_feed_private.subscriptions f
   where f.owner_id = auth.uid()
   order by f.updated_at desc;
$$;

-- Optimistic revision check under row lock. Removed entries become cancellation
-- tombstones, so a polling client can remove them without changing event IDs.
create function public.mosh_feed_replace(p_id uuid, p_revision integer, p_entries jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  current_row mosh_feed_private.subscriptions%rowtype;
  removed jsonb;
  replacement jsonb;
begin
  select * into current_row from mosh_feed_private.subscriptions f
   where f.id = p_id and f.owner_id = auth.uid() and f.revoked_at is null
     and f.expires_at > statement_timestamp() for update;
  if not found then return null; end if;
  if current_row.revision is distinct from p_revision then
    raise exception 'Calendar revision conflict' using errcode = '40001';
  end if;
  perform mosh_feed_private.validate_entries(current_row.kind, p_entries);
  select coalesce(pg_catalog.jsonb_agg(old_entry || '{"status":"cancelled"}'::jsonb), '[]'::jsonb)
    into removed
    from pg_catalog.jsonb_array_elements(current_row.entries) old_entry
   where not exists (select 1 from pg_catalog.jsonb_array_elements(p_entries) new_entry
                     where new_entry->>'id' = old_entry->>'id');
  replacement := p_entries || removed;
  perform mosh_feed_private.validate_entries(current_row.kind, replacement);
  if replacement = current_row.entries then return current_row.revision; end if;
  update mosh_feed_private.subscriptions
     set entries=replacement, revision=current_row.revision+1, updated_at=statement_timestamp()
   where id=current_row.id;
  return current_row.revision+1;
end;
$$;

create function public.mosh_feed_revoke(p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update mosh_feed_private.subscriptions f
    set revoked_at=coalesce(f.revoked_at, statement_timestamp()), entries='[]'::jsonb
  where f.id=p_id and f.owner_id=auth.uid();
  return found;
end;
$$;

-- Use a POST RPC through the future feed gateway. The token is never returned,
-- listed, stored in plaintext, or included in an error.
create function public.mosh_feed_read(p_token text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select pg_catalog.jsonb_build_object('kind', f.kind, 'revision', f.revision,
    'updatedAt', f.updated_at, 'entries', f.entries)
  from mosh_feed_private.subscriptions f
  where p_token ~ '^[0-9a-f]{64}$'
    and f.token_hash = pg_catalog.sha256(pg_catalog.convert_to(p_token, 'UTF8'))
    and f.revoked_at is null and f.expires_at > statement_timestamp();
$$;

revoke execute on function public.mosh_feed_create(text,jsonb), public.mosh_feed_list(),
  public.mosh_feed_replace(uuid,integer,jsonb), public.mosh_feed_revoke(uuid), public.mosh_feed_read(text)
  from public, anon, authenticated;
grant execute on function public.mosh_feed_create(text,jsonb), public.mosh_feed_list(),
  public.mosh_feed_replace(uuid,integer,jsonb), public.mosh_feed_revoke(uuid) to authenticated;
grant execute on function public.mosh_feed_read(text) to anon, authenticated;

commit;
