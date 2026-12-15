begin;
update mosh_collection.sources set adapter='arena',enabled=true,
  review='official calendar and event category metadata'
where id='olympic-park-arena-venue';
update mosh_collection.sources set adapter='tiktok',enabled=true,
  review='official programme with concert category and booking links'
where id='icc-sydney-theatre-venue';
commit;
