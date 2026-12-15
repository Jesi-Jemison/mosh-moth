update mosh_collection.venues set status = 'active' where id = 'registered:state-theatre';
update mosh_collection.sources set
  url = 'https://www.statetheatre.com.au/show-calendar/',
  adapter = 'state',
  options = '{"pilotDetail":"https://www.statetheatre.com.au/show-calendar/joe-jackson/"}',
  review = 'Official concert-tagged calendar, performance sessions and venue-linked Ticketmaster booking',
  enabled = true
where id = 'state-theatre-venue';
update mosh_collection.sources set
  url = 'https://www.ticketmaster.com.au/',
  review = 'Ticketmaster confirmed on official performance pages; separate venue-wide polling pending'
where id = 'state-theatre-tickets';
update mosh_collection.sources set
  adapter = 'venue-feed',
  options = '{"feed":"https://moshtix.com.au/mosh2/rss/GenerateFeed.aspx?feedCode=637490830196732450"}',
  review = 'Official gig page links a Moshtix feed; hosted feed returned HTTP 403',
  enabled = false
where id = 'lazybones-lounge-venue';
update mosh_collection.sources set
  url = 'https://moshtix.com.au/mosh2/rss/GenerateFeed.aspx?feedCode=637490830196732450',
  adapter = 'moshtix-rss',
  review = 'Official venue feed; hosted HTTP 403 access restriction',
  enabled = false
where id = 'lazybones-lounge-tickets';
