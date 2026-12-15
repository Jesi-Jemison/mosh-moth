begin;
-- Listing-derived booking links are evidence, never an automatic URL allowlist.
create view mosh_collection.provider_links with (security_invoker=true) as
select distinct e.venue_id,s.source_id,s.data->>'ticketUrl' as booking_url,
  substring(s.data->>'ticketUrl' from '^https://([^/]+)') as host
from mosh_collection.sightings s join mosh_collection.events e on e.id=s.event_id
where s.data->>'ticketUrl' like 'https://%';

create view mosh_collection.listing_conflicts with (security_invoker=true) as
select event_id, count(*) as listing_count,
  count(distinct local_date)>1 or count(distinct local_time)>1 as date_or_time_differs,
  count(distinct replace(data->>'status','event',''))>1 as status_differs
from mosh_collection.sightings group by event_id
having count(distinct local_date)>1 or count(distinct local_time)>1
  or count(distinct replace(data->>'status','event',''))>1;
commit;
