-- Run only in an isolated test database with these synthetic identities.
begin;
insert into auth.users(id) values
  ('00000000-0000-0000-0000-000000100001'),
  ('00000000-0000-0000-0000-000000100002');

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000100001',true);

do $$
declare
  work jsonb;
  token text;
  feed_id uuid;
  data jsonb;
  seed jsonb := '[{"id":"show@moshmoth.local","title":"Fixture","date":"2026-12-20","status":"scheduled","start":"","venue":"Fixture Venue"}]';
begin
  work:=public.mosh_feed_create('concerts',seed);
  token:=work->>'token';
  feed_id:=(work->>'id')::uuid;
  perform set_config('mosh_test.token',token,true);
  perform set_config('mosh_test.id',feed_id::text,true);
  assert length(token)=64, 'expected an opaque token';
  assert (select count(*) from public.mosh_feed_list())=1, 'owner can list the feed';
  assert public.mosh_feed_replace(feed_id,1,seed)=1, 'same update does not increment';
  assert public.mosh_feed_replace(feed_id,1,'[]')=2, 'removal increments revision';
  data:=public.mosh_feed_read(token);
  assert data#>>'{entries,0,status}'='cancelled', 'removed show produces a tombstone';
  assert data#>>'{entries,0,id}'='show@moshmoth.local', 'tombstone keeps ID';
  begin
    perform public.mosh_feed_replace(feed_id,1,seed);
    raise exception 'stale write was accepted';
  exception when serialization_failure then null;
  end;
  begin
    perform public.mosh_feed_create('concerts','[{"id":"show@moshmoth.local","title":"Fixture","date":"2026-12-20","status":"scheduled","ticketAccessUrl":"private"}]');
    raise exception 'private field was accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.mosh_feed_create('busy','[{"id":"busy@moshmoth.local","title":"Private appointment","date":"2026-12-20","status":"scheduled","busy":true}]');
    raise exception 'busy label was accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.mosh_feed_create('concerts', seed||seed);
    raise exception 'duplicate event IDs were accepted';
  exception when invalid_parameter_value then null;
  end;
  assert public.mosh_feed_read(repeat('0',64)) is null, 'wrong token must not resolve';
end;
$$;

select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000100002',true);
do $$
declare
  feed_id uuid := current_setting('mosh_test.id')::uuid;
begin
  assert (select count(*) from public.mosh_feed_list())=0, 'no cross-account listing';
  assert public.mosh_feed_replace(feed_id,2,'[]') is null, 'no cross-account writes';
  assert not public.mosh_feed_revoke(feed_id), 'no cross-account revocation';
end;
$$;

reset role;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $$
begin
  assert public.mosh_feed_read(current_setting('mosh_test.token')) is not null, 'anonymous reader needs only the capability';
  assert not has_function_privilege('anon','public.mosh_feed_create(text,jsonb)','EXECUTE'), 'anonymous publishing blocked';
  assert not has_schema_privilege('anon','mosh_feed_private','USAGE'), 'raw storage blocked';
end;
$$;

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000100001',true);
do $$
begin
  assert public.mosh_feed_revoke(current_setting('mosh_test.id')::uuid), 'owner may revoke';
  assert public.mosh_feed_read(current_setting('mosh_test.token')) is null, 'revocation takes effect on next read';
end;
$$;
rollback;
