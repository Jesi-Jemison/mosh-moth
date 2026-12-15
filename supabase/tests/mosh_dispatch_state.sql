-- Isolated database only. No provider is called.
begin;
set local role service_role;
do $$
declare
  current_edition date:=date_trunc('month',statement_timestamp() at time zone 'Australia/Sydney')::date;
  future_edition date:=(current_edition+interval '1 month')::date;
  item record;
  code text;
begin
  assert not has_function_privilege('anon','public.mosh_dispatch_claim()','EXECUTE');
  assert not has_function_privilege('authenticated','public.mosh_dispatch_queue(text,date,text)','EXECUTE');
  code:=public.mosh_dispatch_request('fixture@example.test',true,false,'v1');
  assert public.mosh_dispatch_queue('monthly',(current_edition-interval '1 month')::date,repeat('c',64))=0;
  assert not public.mosh_dispatch_confirm(repeat('0',64));
  assert public.mosh_dispatch_confirm(code), 'genuine confirmation opts in';
  assert not public.mosh_dispatch_confirm(code), 'confirmation is single use';
  assert public.mosh_dispatch_queue('monthly',current_edition,repeat('a',64))=1;
  assert public.mosh_dispatch_queue('monthly',current_edition,repeat('a',64))=0, 'repeated queue is idempotent';
  assert public.mosh_dispatch_queue('monthly',future_edition,repeat('b',64))=1;
  begin
    perform public.mosh_dispatch_queue('monthly',current_edition,repeat('d',64));
    raise exception 'Previously approved edition accepted different content';
  exception when invalid_parameter_value then null;
  end;
  select * into item from public.mosh_dispatch_claim();
  assert found and item.edition_date=current_edition;
  assert not public.mosh_dispatch_complete(item.delivery_id,gen_random_uuid()), 'wrong lease cannot acknowledge';
  assert public.mosh_dispatch_complete(item.delivery_id,item.lease_token);
  assert not public.mosh_dispatch_complete(item.delivery_id,item.lease_token);
  assert not exists(select 1 from public.mosh_dispatch_claim()), 'future edition is not leased';
  assert public.mosh_dispatch_suppress(item.recipient_id,item.generation), 'unsubscribe suppresses';
  assert public.mosh_dispatch_suppress(item.recipient_id,item.generation), 'unsubscribe is idempotent';
  code:=public.mosh_dispatch_request('fixture@example.test',true,false,'v2');
  assert not exists(select 1 from public.mosh_dispatch_claim()), 'pending reconfirmation does not unsuppress';
  assert public.mosh_dispatch_confirm(code);
  assert not public.mosh_dispatch_suppress(item.recipient_id,item.generation), 'old unsubscribe proof cannot apply to new consent';
  assert public.mosh_dispatch_queue('monthly',current_edition,repeat('a',64))=0;
end;
$$;
rollback;
