begin;
create table if not exists public.mosh_workspaces (
 user_id uuid primary key references auth.users(id) on delete cascade,
 revision integer not null default 1 check(revision>0),
 data jsonb not null check(jsonb_typeof(data)='object' and octet_length(data::text)<=3000000),
 updated_at timestamptz not null default now()
);
alter table public.mosh_workspaces enable row level security;
revoke all on public.mosh_workspaces from public,anon,authenticated;
grant select,insert,update on public.mosh_workspaces to authenticated;
create policy mosh_workspace_owner on public.mosh_workspaces for all to authenticated
 using((select auth.uid())=user_id) with check((select auth.uid())=user_id);
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('mosh-private','mosh-private',false,15728640,array['application/pdf','image/png','image/jpeg','image/webp']);
create policy mosh_file_read on storage.objects for select to authenticated
 using(bucket_id='mosh-private' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy mosh_file_insert on storage.objects for insert to authenticated
 with check(bucket_id='mosh-private' and (storage.foldername(name))[1]=(select auth.uid())::text);
-- No public read or overwrite/update policy. Replacements receive a new ID.
-- Retired files stay private until an owner-scoped retention/cleanup pass.
commit;
