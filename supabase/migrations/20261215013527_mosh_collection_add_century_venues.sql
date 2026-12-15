begin;
update mosh_collection.sources set enabled=true,review='official Century upcoming calendar and concert details'
where id in ('factory-theatre-venue','manning-bar-venue','metro-theatre-venue');
update mosh_collection.sources set options='{"room":"Metro Theatre"}' where id='metro-theatre-venue';
update mosh_collection.sources set review='subvenue of Metro Theatre; needs room-specific extraction'
where id='metro-social-venue';
update mosh_collection.sources set review='venue booking links use Moshtix; provider polling on hold',
  url='https://www.moshtix.com.au/' where id='manning-bar-tickets';
update mosh_collection.sources set url='https://thelansdownepub.com.au/whatson'
where id='lansdowne-venue';
update mosh_collection.sources set url='https://tickets.oztix.com.au/outlet/event/30d7f11b-243b-4bb6-a941-05737340cab3',
  review='venue-linked Oztix music event; venue-wide ticketing calendar unverified' where id='chippo-hotel-tickets';
update mosh_collection.sources set url='https://ra.co/events/2589004',
  review='venue-linked Resident Advisor example; provider access and calendar pending' where id='red-rattler-tickets';
update mosh_collection.venues set status='active' where id='registered:manning-bar';
commit;
