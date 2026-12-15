begin;
update mosh_collection.sources set enabled=true,review='official site embeds structured listing data'
where id='roundhouse-venue';
update mosh_collection.sources set enabled=true,url='https://crowbarsyd.oztix.com.au/',adapter='oztix-list',
  review='venue-branded official ticketing calendar', options='{"venueName":"Crowbar Sydney","pilotDetail":"https://crowbarsyd.oztix.com.au/Default.aspx?Event=251724"}'
where id='crowbar-sydney-tickets';
update mosh_collection.sources set review='hosted HTTP 403; paused pending provider access',
  enabled=false where id in ('oxford-art-factory-venue','oxford-art-factory-tickets');
update mosh_collection.sources set url='https://thehordern.com.au/event/'
where id='hordern-pavilion-venue';
update mosh_collection.sources set url='https://www.axs.com/',review='venue confirms AXS; automation terms pending'
where id='hordern-pavilion-tickets';
update mosh_collection.sources set review='robots.txt disallows published listing data route'
where id='city-recital-hall-venue';
update mosh_collection.sources set url='https://tickets.cityrecitalhall.com/',review='venue-linked booking site presents an access challenge'
where id='city-recital-hall-tickets';
commit;
