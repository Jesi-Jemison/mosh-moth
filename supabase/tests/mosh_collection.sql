begin;

insert into mosh_collection.venues (id, name, status)
values ('mosh-collection-test', 'Test Venue', 'active');
insert into mosh_collection.sources (id, venue_id, kind, url, adapter, review, enabled)
values
  ('mosh-test-venue', 'mosh-collection-test', 'venue', 'https://venue.example/', 'structured', 'Test', true),
  ('mosh-test-tickets', 'mosh-collection-test', 'ticketing', 'https://tickets.example/', 'structured', 'Test', true);

do $test$
declare
  listing record;
  lease uuid;
  snapshot jsonb;
  page jsonb;
  show_id uuid;
begin
  for listing in select * from (values
    ('mosh-test-venue', 'https://venue.example/show', 'eventscheduled'),
    ('mosh-test-tickets', 'https://tickets.example/booking', 'eventcancelled')
  ) as test(source_key, url, status) loop
    lease := gen_random_uuid();
    snapshot := jsonb_build_object('source_id', 'local-provider-id', 'canonical_url', listing.url,
      'artist', 'Verification Band', 'artist_key', 'verification band',
      'local_date', '2099-01-01', 'local_time', '20:00', 'starts_at', '2099-01-01T09:00:00Z',
      'data', jsonb_build_object('status', listing.status));
    page := jsonb_build_object('url', listing.url, 'hash', repeat('a', 64),
      'object', listing.source_key || '/fixture.gz', 'bytes', 14, 'rows', jsonb_build_array(snapshot));
    perform public.mosh_collection_claim(listing.source_key, 'manual-verification', lease);
    perform public.mosh_collection_checkpoint(listing.source_key, 'manual-verification', lease,
      jsonb_build_object('pages', jsonb_build_array(page), 'visited', jsonb_build_array(listing.url),
        'pending', '[]'::jsonb, 'status', 'complete'));
    if public.mosh_collection_claim(listing.source_key, 'manual-verification', gen_random_uuid()) is not null then
      raise exception 'Completed source run was claimed a second time';
    end if;
  end loop;

  select id into strict show_id from mosh_collection.events where venue_id = 'mosh-collection-test';
  if (select count(*) from mosh_collection.sightings where event_id = show_id) <> 2 then
    raise exception 'Expected one concert linked to two independent listings';
  end if;
  if not exists (select 1 from mosh_collection.listing_conflicts where event_id = show_id and status_differs) then
    raise exception 'Disagreement about status was not flagged';
  end if;

  lease := gen_random_uuid();
  perform public.mosh_collection_claim('mosh-test-venue', 'manual-empty-listing', lease);
  perform public.mosh_collection_checkpoint('mosh-test-venue', 'manual-empty-listing', lease,
    jsonb_build_object('pages', '[]'::jsonb, 'pending', '[]'::jsonb, 'status', 'complete'));
  if not exists (select 1 from mosh_collection.sightings
    where event_id = show_id and source_id = 'mosh-test-venue' and data->>'status' = 'eventscheduled') then
    raise exception 'A missing listing changed a stored status';
  end if;
end
$test$;

rollback;
