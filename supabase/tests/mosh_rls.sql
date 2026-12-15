begin;
insert into auth.users(id,aud,role) values
 ('f6000000-0000-4000-8000-000000000001','authenticated','authenticated'),
 ('f6000000-0000-4000-8000-000000000002','authenticated','authenticated');
insert into public.mosh_workspaces(user_id,data) values
 ('f6000000-0000-4000-8000-000000000001','{"schema":3,"vault":[],"watchlist":[],"settings":{},"assets":[]}'),
 ('f6000000-0000-4000-8000-000000000002','{"schema":3,"vault":[],"watchlist":[],"settings":{},"assets":[]}');
insert into storage.objects(bucket_id,name) values
 ('mosh-private','f6000000-0000-4000-8000-000000000001/synthetic-policy-test'),
 ('mosh-private','f6000000-0000-4000-8000-000000000002/synthetic-policy-test');
set local role authenticated;
set local request.jwt.claims='{"sub":"f6000000-0000-4000-8000-000000000001","role":"authenticated"}';
do $test$
declare n integer;
begin
 if (select count(*) from public.mosh_workspaces)<>1 then raise exception 'FAIL workspace isolation';end if;
 update public.mosh_workspaces set revision=2 where user_id='f6000000-0000-4000-8000-000000000002';
 get diagnostics n=row_count;if n<>0 then raise exception 'FAIL foreign update';end if;
 update public.mosh_workspaces set revision=2 where user_id='f6000000-0000-4000-8000-000000000001' and revision=1;
 get diagnostics n=row_count;if n<>1 then raise exception 'FAIL owner CAS';end if;
 update public.mosh_workspaces set revision=3 where user_id='f6000000-0000-4000-8000-000000000001' and revision=1;
 get diagnostics n=row_count;if n<>0 then raise exception 'FAIL stale CAS';end if;
 if (select count(*) from storage.objects where bucket_id='mosh-private')<>1 then raise exception 'FAIL file isolation';end if;
 begin
  update public.mosh_workspaces set user_id='f6000000-0000-4000-8000-000000000003' where user_id='f6000000-0000-4000-8000-000000000001';
  raise exception 'FAIL owner transfer accepted';
 exception when insufficient_privilege then null;end;
 begin
  insert into storage.objects(bucket_id,name) values('mosh-private','f6000000-0000-4000-8000-000000000002/forbidden-test');
  raise exception 'FAIL foreign file insert accepted';
 exception when insufficient_privilege then null;end;
 begin
  update storage.objects set name='overwritten' where bucket_id='mosh-private';
  get diagnostics n=row_count;if n>0 then raise exception 'FAIL immutable file overwritten';end if;
 exception when insufficient_privilege then null;end;
end $test$;
set local role anon;
do $test$
begin
 begin perform * from public.mosh_workspaces;raise exception 'FAIL anonymous workspace read';
 exception when insufficient_privilege then null;end;
 if exists(select 1 from storage.objects where bucket_id='mosh-private') then raise exception 'FAIL anonymous file read';end if;
end $test$;
reset role;
select 'PASS: owner isolation, cross-owner write denial, revision CAS, immutable files and anonymous denial' as result,
 (select public from storage.buckets where id='mosh-private') as bucket_public;
rollback;

