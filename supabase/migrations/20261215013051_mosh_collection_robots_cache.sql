begin;
alter table mosh_collection.runs add column robots_cache jsonb not null default '{}';
create function public.mosh_collection_cache_robots(src text,rkey text,lease uuid,cache jsonb)
returns void language sql security definer set search_path='' as $$
  update mosh_collection.runs set robots_cache=cache
  where source_id=src and run_key=rkey and lease_id=lease and lease_until>now()
    and jsonb_typeof(cache)='object' and octet_length(cache::text)<280000;
$$;
revoke all on function public.mosh_collection_cache_robots(text,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.mosh_collection_cache_robots(text,text,uuid,jsonb) to service_role;
commit;
