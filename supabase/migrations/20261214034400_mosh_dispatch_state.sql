begin;

-- Service-only database contract. Nothing in this migration sends mail.
create schema mosh_dispatch_private;
revoke all on schema mosh_dispatch_private from public, anon, authenticated, service_role;

create table mosh_dispatch_private.subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  monthly boolean not null default false,
  seasonal boolean not null default false,
  pending_monthly boolean not null default false,
  pending_seasonal boolean not null default false,
  consent_version text,
  pending_version text not null,
  confirmed_at timestamptz,
  suppressed_at timestamptz,
  generation integer not null default 0,
  confirm_hash bytea unique,
  confirm_until timestamptz
);
create table mosh_dispatch_private.editions (
  kind text not null check (kind in ('monthly','seasonal')),
  edition_date date not null check (extract(day from edition_date)=1
    and (kind='monthly' or extract(month from edition_date) in (3,6,9,12))),
  approved_at timestamptz not null default statement_timestamp(),
  content_ref text not null check (content_ref ~ '^[a-f0-9]{64}$'),
  primary key(kind,edition_date)
);
create table mosh_dispatch_private.deliveries (
  id uuid primary key default gen_random_uuid(),
  recipient uuid not null references mosh_dispatch_private.subscribers(id) on delete cascade,
  kind text not null,
  edition_date date not null,
  generation integer not null,
  status text not null default 'queued' check (status in ('queued','leased','sent','suppressed')),
  lease uuid,
  lease_until timestamptz,
  attempts integer not null default 0,
  sent_at timestamptz,
  unique(recipient,kind,edition_date),
  foreign key(kind,edition_date) references mosh_dispatch_private.editions(kind,edition_date)
);
alter table mosh_dispatch_private.subscribers enable row level security;
alter table mosh_dispatch_private.editions enable row level security;
alter table mosh_dispatch_private.deliveries enable row level security;
revoke all on all tables in schema mosh_dispatch_private from public, anon, authenticated, service_role;

create function public.mosh_dispatch_request(p_email text,p_monthly boolean,p_seasonal boolean,p_consent_version text)
returns text language plpgsql security definer set search_path='' as $$
declare
  email_key text:=pg_catalog.lower(pg_catalog.btrim(p_email));
  raw_token text:=pg_catalog.replace(gen_random_uuid()::text || gen_random_uuid()::text,'-','');
begin
  if email_key is null or pg_catalog.length(email_key)>254
    or email_key !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    or not (coalesce(p_monthly,false) or coalesce(p_seasonal,false))
    or nullif(pg_catalog.btrim(p_consent_version),'') is null or pg_catalog.length(p_consent_version)>80 then
    raise exception 'Invalid Dispatch opt-in' using errcode='22023';
  end if;
  insert into mosh_dispatch_private.subscribers(email,pending_monthly,pending_seasonal,pending_version,confirm_hash,confirm_until)
    values(email_key,coalesce(p_monthly,false),coalesce(p_seasonal,false),p_consent_version,
           pg_catalog.sha256(pg_catalog.convert_to(raw_token,'UTF8')),statement_timestamp()+interval '48 hours')
  on conflict(email) do update set pending_monthly=excluded.pending_monthly,pending_seasonal=excluded.pending_seasonal,
     pending_version=excluded.pending_version,confirm_hash=excluded.confirm_hash,confirm_until=excluded.confirm_until;
  return raw_token;
end;
$$;

create function public.mosh_dispatch_confirm(p_token text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  update mosh_dispatch_private.subscribers
     set monthly=pending_monthly,seasonal=pending_seasonal,consent_version=pending_version,
         confirmed_at=statement_timestamp(),suppressed_at=null,confirm_hash=null,confirm_until=null,
         generation=case when suppressed_at is not null or confirmed_at is null then generation+1 else generation end
   where p_token ~ '^[0-9a-f]{64}$' and confirm_until>statement_timestamp()
     and confirm_hash=pg_catalog.sha256(pg_catalog.convert_to(p_token,'UTF8'));
  return found;
end;
$$;

-- The future gateway must verify a signed unsubscribe link against both fields.
create function public.mosh_dispatch_suppress(p_id uuid,p_generation integer)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  update mosh_dispatch_private.subscribers
     set suppressed_at=coalesce(suppressed_at,statement_timestamp()),confirm_hash=null,confirm_until=null
   where id=p_id and generation=p_generation and confirmed_at is not null;
  if not found then return false; end if;
  update mosh_dispatch_private.deliveries set status='suppressed',lease=null,lease_until=null
    where recipient=p_id and status in ('queued','leased');
  return true;
end;
$$;

-- Called only after a specific immutable content revision is approved.
create function public.mosh_dispatch_queue(p_kind text,p_edition date,p_content_ref text)
returns integer language plpgsql security definer set search_path='' as $$
declare
  inserted integer;
begin
  insert into mosh_dispatch_private.editions(kind,edition_date,content_ref) values(p_kind,p_edition,p_content_ref)
    on conflict(kind,edition_date) do nothing;
  if not exists(select 1 from mosh_dispatch_private.editions e where e.kind=p_kind
      and e.edition_date=p_edition and e.content_ref=p_content_ref) then
    raise exception 'Edition content has already been approved' using errcode='22023';
  end if;
  insert into mosh_dispatch_private.deliveries(recipient,kind,edition_date,generation)
    select s.id,p_kind,p_edition,s.generation from mosh_dispatch_private.subscribers s
      join mosh_dispatch_private.editions e on e.kind=p_kind and e.edition_date=p_edition
     where s.confirmed_at<=e.approved_at and s.suppressed_at is null
       and case when p_kind='monthly' then s.monthly else s.seasonal end
  on conflict(recipient,kind,edition_date) do nothing;
  get diagnostics inserted=row_count;
  return inserted;
end;
$$;

create function public.mosh_dispatch_claim()
returns table(delivery_id uuid,recipient_id uuid,email text,generation integer,kind text,edition_date date,
              content_ref text,lease_token uuid)
language sql security definer set search_path='' as $$
  with candidate as (
    select d.id from mosh_dispatch_private.deliveries d
    join mosh_dispatch_private.subscribers s on s.id=d.recipient
    where (d.status='queued' or (d.status='leased' and d.lease_until<=statement_timestamp()))
      and d.attempts<3 and s.suppressed_at is null and s.generation=d.generation
      and case when d.kind='monthly' then s.monthly else s.seasonal end
      and d.edition_date<=(statement_timestamp() at time zone 'Australia/Sydney')::date
    order by d.edition_date,d.id
    limit 1 for update of d skip locked
  ), leased as (
    update mosh_dispatch_private.deliveries d set status='leased',lease=gen_random_uuid(),
      lease_until=statement_timestamp()+interval '10 minutes',attempts=d.attempts+1
     from candidate c where d.id=c.id returning d.*
  )
  select d.id,d.recipient,s.email,d.generation,d.kind,d.edition_date,e.content_ref,d.lease
    from leased d join mosh_dispatch_private.subscribers s on s.id=d.recipient
    join mosh_dispatch_private.editions e on (e.kind,e.edition_date)=(d.kind,d.edition_date);
$$;

create function public.mosh_dispatch_complete(p_delivery uuid,p_lease uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  update mosh_dispatch_private.deliveries set status='sent',sent_at=statement_timestamp()
    where id=p_delivery and lease=p_lease and status='leased';
  return found;
end;
$$;

revoke execute on function public.mosh_dispatch_request(text,boolean,boolean,text),public.mosh_dispatch_confirm(text),
  public.mosh_dispatch_suppress(uuid,integer),public.mosh_dispatch_queue(text,date,text),
  public.mosh_dispatch_claim(),public.mosh_dispatch_complete(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.mosh_dispatch_request(text,boolean,boolean,text),public.mosh_dispatch_confirm(text),
  public.mosh_dispatch_suppress(uuid,integer),public.mosh_dispatch_queue(text,date,text),
  public.mosh_dispatch_claim(),public.mosh_dispatch_complete(uuid,uuid) to service_role;

commit;
