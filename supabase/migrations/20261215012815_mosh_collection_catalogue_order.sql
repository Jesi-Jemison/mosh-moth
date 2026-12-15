begin;
create or replace function public.mosh_collection_catalogue(from_day date default null, batch_size integer default 100,
  after_event uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when exists(select 1 from public.mosh_workspaces w where w.user_id=(select auth.uid()))
  then coalesce((select jsonb_agg(to_jsonb(result) order by result.local_date, result.id) from (
    select e.id,e.venue_id,e.local_date,e.local_time,
      coalesce(e.match_issue,(select 'Official listings disagree on date, time or status.'
       from mosh_collection.listing_conflicts c where c.event_id=e.id)) as match_issue,
      (select jsonb_agg(jsonb_build_object('artist',s.artist,'source',src.kind,'url',s.canonical_url,
        'date',s.local_date,'time',s.local_time,'startsAt',s.starts_at,'checked',s.last_seen,'details',s.data)
        order by src.priority,s.source_id)
       from mosh_collection.sightings s join mosh_collection.sources src on src.id=s.source_id
       where s.event_id=e.id) as listings
    from mosh_collection.events e
    where e.local_date >= coalesce(from_day,(now() at time zone 'Australia/Sydney')::date)
      and (after_event is null or (e.local_date,e.id)>(
        select cursor_event.local_date,cursor_event.id from mosh_collection.events cursor_event
        where cursor_event.id=after_event))
    order by e.local_date,e.id limit greatest(1,least(coalesce(batch_size,100),200))
  ) result),'[]'::jsonb) else '[]'::jsonb end;
$$;

commit;
