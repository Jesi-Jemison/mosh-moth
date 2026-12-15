begin;
create schema mosh_collection;
revoke all on schema mosh_collection from public, anon, authenticated;

create table mosh_collection.venues (
  id text primary key, name text not null, status text not null,
  parent_id text references mosh_collection.venues, aliases text[] not null default '{}'
);
create table mosh_collection.sources (
  id text primary key, venue_id text not null references mosh_collection.venues,
  kind text not null check (kind in ('venue','ticketing')), url text,
  adapter text, review text not null, options jsonb not null default '{}',
  enabled boolean not null default false, priority integer not null default 50,
  check (not enabled or (url like 'https://%' and adapter is not null))
);
create table mosh_collection.runs (
  source_id text not null references mosh_collection.sources,
  run_key text not null, status text not null default 'queued'
    check (status in ('queued','running','complete','partial','blocked','failed')),
  pending jsonb, visited jsonb not null default '[]', lease_id uuid, lease_until timestamptz,
  issues jsonb not null default '[]', new_events integer not null default 0,
  sightings integer not null default 0, attempts integer not null default 0,
  retry_at timestamptz, started_at timestamptz not null default now(), finished_at timestamptz,
  primary key (source_id, run_key)
);
create table mosh_collection.archives (
  source_id text not null references mosh_collection.sources, url text not null,
  content_hash text not null, object_path text not null unique,
  first_fetched timestamptz not null default now(), last_fetched timestamptz not null default now(),
  byte_count integer not null, expired_at timestamptz,
  primary key (source_id, url, content_hash)
);
create table mosh_collection.events (
  id uuid primary key default gen_random_uuid(), venue_id text not null references mosh_collection.venues,
  artist_key text not null, local_date date not null, local_time time,
  match_issue text, first_seen timestamptz not null default now()
);
create index collection_event_lookup on mosh_collection.events(venue_id, local_date, artist_key);
create table mosh_collection.sightings (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references mosh_collection.events,
  source_id text not null references mosh_collection.sources,
  source_event_id text not null, canonical_url text not null,
  local_date date not null, local_time time, starts_at timestamptz, artist text not null, data jsonb not null,
  first_seen timestamptz not null default now(), last_seen timestamptz not null default now(),
  unique (source_id, source_event_id, local_date, local_time) -- NULL times are handled by ingest
);
create index collection_sighting_url on mosh_collection.sightings(canonical_url);
create index collection_event_sightings on mosh_collection.sightings(event_id);
create table mosh_collection.history (
  id bigint generated always as identity primary key, sighting_id uuid not null references mosh_collection.sightings,
  archive_path text not null references mosh_collection.archives(object_path),
  run_key text not null, observed_at timestamptz not null default now(), snapshot jsonb not null
);
alter table mosh_collection.venues enable row level security;
alter table mosh_collection.sources enable row level security;
alter table mosh_collection.runs enable row level security;
alter table mosh_collection.archives enable row level security;
alter table mosh_collection.events enable row level security;
alter table mosh_collection.sightings enable row level security;
alter table mosh_collection.history enable row level security;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('mosh-source-pages','mosh-source-pages',false,2097152,array['application/gzip']);

create function public.mosh_collection_authorize(secret text) returns boolean
language sql security definer set search_path = '' as $$
  select length(secret) = 64 and exists (
    select 1 from vault.decrypted_secrets
    where name = 'mosh_collection_token' and decrypted_secret = secret
  );
$$;

create function public.mosh_collection_claim(src text, rkey text, lease uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare job mosh_collection.runs; source mosh_collection.sources;
begin
  select * into source from mosh_collection.sources where id=src and enabled for update;
  if not found then return null; end if;
  if exists(select 1 from mosh_collection.runs where source_id=src and lease_until>now()) then return null; end if;
  insert into mosh_collection.runs(source_id,run_key) values (src,rkey) on conflict do nothing;
  update mosh_collection.runs
  set status='running', lease_id=lease, lease_until=now()+interval '80 seconds'
  where source_id=src and run_key=rkey and status in ('queued','running')
    and (retry_at is null or retry_at<=now())
  returning * into job;
  if not found then return null; end if;
  return jsonb_build_object('source',to_jsonb(source),'job',to_jsonb(job),
    'expired',coalesce((select jsonb_agg(object_path) from
      (select object_path from mosh_collection.archives
       where source_id=src and expired_at is null and last_fetched<now()-interval '30 days'
       order by last_fetched limit 100) a),'[]'::jsonb));
end;
$$;

create function public.mosh_collection_checkpoint(src text, rkey text, lease uuid, result jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  source mosh_collection.sources; current_job mosh_collection.runs; page jsonb;
  sight mosh_collection.sightings; row_data jsonb; picked uuid; candidates uuid[];
  event_date date; event_time time; n integer:=0; matched integer:=0; issue text; archive text;
begin
  select * into current_job from mosh_collection.runs where source_id=src and run_key=rkey
    and lease_id=lease and lease_until>now() for update;
  if not found then raise exception 'Collector lease expired'; end if;
  select * into source from mosh_collection.sources where id=src;
  -- A transaction-level lock serializes cross-source identity matching within a venue.
  perform pg_advisory_xact_lock(hashtextextended('mosh-collection:'||source.venue_id,0));
  for page in select value from jsonb_array_elements(coalesce(result->'pages','[]')) loop
    archive:=page->>'object';
    insert into mosh_collection.archives(source_id,url,content_hash,object_path,byte_count)
    values (src,page->>'url',page->>'hash',archive,(page->>'bytes')::integer)
    on conflict(source_id,url,content_hash) do update set last_fetched=now(),expired_at=null;
    for row_data in select value from jsonb_array_elements(page->'rows') loop
      event_date:=(row_data->>'local_date')::date;
      event_time:=(row_data->>'local_time')::time;
      picked:=null;
      issue:=null;
      select * into sight from mosh_collection.sightings where source_id=src
        and source_event_id=row_data->>'source_id' and local_date=event_date and local_time is not distinct from event_time;
      if not found then
        -- Keep a known source ID across a correction when the adapter identifies a single performance.
        select * into sight from mosh_collection.sightings where source_id=src
          and source_event_id=row_data->>'source_id' and source_event_id<>canonical_url
          and (select count(*) from mosh_collection.sightings s2
               where s2.source_id=src and s2.source_event_id=row_data->>'source_id')=1;
      end if;
      if sight.id is not null then
        picked:=sight.event_id;
        if (sight.local_date,sight.local_time) is distinct from (event_date,event_time) then
          update mosh_collection.events set match_issue='Source corrected the published date or time',
            local_date=event_date,local_time=event_time where id=picked;
        end if;
      else
        select array_agg(distinct s.event_id) into candidates
        from mosh_collection.sightings s join mosh_collection.events e on e.id=s.event_id
        where e.venue_id=source.venue_id and s.local_date=event_date
          and (s.local_time=event_time or s.local_time is null or event_time is null)
          and (s.canonical_url=row_data->>'canonical_url'
            or s.data->>'ticketUrl'=row_data->>'canonical_url'
            or s.canonical_url=row_data->'data'->>'ticketUrl');
        if coalesce(cardinality(candidates),0)=0 then
          select array_agg(e.id) into candidates from mosh_collection.events e
          where e.venue_id=source.venue_id and e.local_date=event_date and e.artist_key=row_data->>'artist_key'
            and (e.local_time=event_time or e.local_time is null or event_time is null)
            and not exists(select 1 from mosh_collection.sightings s where s.event_id=e.id and s.source_id=src);
        end if;
        if cardinality(candidates)=1 then
          picked:=candidates[1];
        elsif cardinality(candidates)>1 then
          issue:='Multiple candidate performances. Review identity before merging.';
        elsif exists(select 1 from mosh_collection.events e where e.venue_id=source.venue_id
          and e.local_date=event_date and e.artist_key=row_data->>'artist_key') then
          issue:='Another listing has the same billed artist and date. Review time or performance identity.';
        end if;
        if picked is null then
          insert into mosh_collection.events(venue_id,artist_key,local_date,local_time,match_issue)
          values(source.venue_id,row_data->>'artist_key',event_date,event_time,issue) returning id into picked;
          n:=n+1;
        end if;
      end if;
      -- A page omission never touches a sighting or changes its status.
      if sight.id is null or (sight.canonical_url,sight.artist,sight.local_date,sight.local_time,sight.data) is distinct from
        (row_data->>'canonical_url',row_data->>'artist',event_date,event_time,row_data->'data') then
        if sight.id is null then
          insert into mosh_collection.sightings(event_id,source_id,source_event_id,canonical_url,
            local_date,local_time,starts_at,artist,data)
          values(picked,src,row_data->>'source_id',row_data->>'canonical_url',event_date,event_time,
            (row_data->>'starts_at')::timestamptz,row_data->>'artist',row_data->'data')
          returning * into sight;
        else
          update mosh_collection.sightings set canonical_url=row_data->>'canonical_url',local_date=event_date,
            local_time=event_time,starts_at=(row_data->>'starts_at')::timestamptz,
            artist=row_data->>'artist',data=row_data->'data',last_seen=now() where id=sight.id;
        end if;
        insert into mosh_collection.history(sighting_id,archive_path,run_key,snapshot)
        values(sight.id,archive,rkey,row_data);
      else
        update mosh_collection.sightings set last_seen=now() where id=sight.id;
      end if;
      matched:=matched+1;
    end loop;
  end loop;
  update mosh_collection.archives set expired_at=now() where source_id=src
    and object_path in (select jsonb_array_elements_text(coalesce(result->'expired','[]')));
  update mosh_collection.runs set lease_id=null,
    -- Retain the host lease briefly between invocations for Crawl-delay.
    lease_until=now()+make_interval(secs=>coalesce((result->>'cooldown')::integer,0)),
    pending=result->'pending', visited=visited||coalesce(result->'visited','[]'),
    issues=issues||coalesce(result->'issues','[]'), status=result->>'status',
    new_events=new_events+n, sightings=sightings+matched,
    attempts=coalesce((result->>'attempts')::integer,0),
    retry_at=nullif(result->>'retry_at','')::timestamptz,
    finished_at=case when result->>'status'<>'queued' then now() end
  where source_id=src and run_key=rkey;
end;
$$;

create function public.mosh_collection_catalogue(from_day date default null, batch_size integer default 100,
  after_event uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when exists(select 1 from public.mosh_workspaces w where w.user_id=(select auth.uid()))
  then coalesce((select jsonb_agg(to_jsonb(result) order by result.id) from (
    select e.id,e.venue_id,e.local_date,e.local_time,e.match_issue,
      (select jsonb_agg(jsonb_build_object('artist',s.artist,'source',src.kind,'url',s.canonical_url,
        'date',s.local_date,'time',s.local_time,'startsAt',s.starts_at,'checked',s.last_seen,'details',s.data)
        order by src.priority,s.source_id)
       from mosh_collection.sightings s join mosh_collection.sources src on src.id=s.source_id
       where s.event_id=e.id) as listings
    from mosh_collection.events e
    where e.local_date >= coalesce(from_day,(now() at time zone 'Australia/Sydney')::date)
      and (after_event is null or e.id>after_event)
    order by e.id limit greatest(1,least(coalesce(batch_size,100),200))
  ) result),'[]'::jsonb) else '[]'::jsonb end;
$$;

revoke all on function public.mosh_collection_authorize(text),public.mosh_collection_claim(text,text,uuid),
 public.mosh_collection_checkpoint(text,text,uuid,jsonb),public.mosh_collection_catalogue(date,integer,uuid)
 from public, anon, authenticated;
grant execute on function public.mosh_collection_authorize(text),public.mosh_collection_claim(text,text,uuid),
 public.mosh_collection_checkpoint(text,text,uuid,jsonb) to service_role;
grant execute on function public.mosh_collection_catalogue(date,integer,uuid) to authenticated;
commit;
