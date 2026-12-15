begin;
create extension if not exists pg_net;
-- Configure the collector token and function URL in Vault before dispatching.
create function public.mosh_collection_dispatch(src text,rkey text,follow boolean default false) returns bigint
language plpgsql security definer set search_path = '' as $$
declare token text; url text;
begin
  if not exists(select 1 from mosh_collection.sources where id=src and enabled) then return null; end if;
  select decrypted_secret into token from vault.decrypted_secrets where name='mosh_collection_token';
  select decrypted_secret into url from vault.decrypted_secrets where name='mosh_collection_function_url';
  if token is null or url is null then raise exception 'Collector URL or token missing from Vault'; end if;
  return net.http_post(url:=url,
    body:=jsonb_build_object('source',src,'run',rkey,'follow',follow),
    headers:=jsonb_build_object('Content-Type','application/json','x-mosh-collector-token',token),
    timeout_milliseconds:=65000);
end;
$$;
revoke all on function public.mosh_collection_dispatch(text,text,boolean) from public,anon,authenticated;
grant execute on function public.mosh_collection_dispatch(text,text,boolean) to service_role;
commit;
