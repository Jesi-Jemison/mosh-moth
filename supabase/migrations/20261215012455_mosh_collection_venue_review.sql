begin;
update mosh_collection.sources set url='https://www.sydneyoperahouse.com/contemporary-music',
 adapter='opera',enabled=true,review='official contemporary-music listings and performance tables'
where id='sydney-opera-house-venue';
update mosh_collection.sources set review='venue is the official box office; event booking links recorded from venue listing'
where id='sydney-opera-house-tickets';
update mosh_collection.sources set url='https://lazyboneslounge.com.au/gigs/' where id='lazybones-lounge-venue';
update mosh_collection.sources set url='https://www.manningbar.com/?s&key=upcoming',
 adapter='century',review='Century calendar discovered; verify venue adapter on this origin'
where id='manning-bar-venue';
update mosh_collection.sources set
 url='https://www.moshtix.com.au/mosh2/rss/GenerateFeed.aspx?feedCode=636585353224954395',
 review='venue publishes Moshtix feed; provider access must be confirmed'
where id='vanguard-tickets';
update mosh_collection.sources set review='venue listing delegates to Oztix; collect the official venue-branded Oztix calendar'
where id='crowbar-sydney-venue';
update mosh_collection.sources set review='venue uses buyer-facing JavaScript catalogue; adapter review pending'
where id='hordern-pavilion-venue';
update mosh_collection.sources set review='published ticket links, including Moshtix; independent polling pending'
where id='roundhouse-tickets';
commit;
