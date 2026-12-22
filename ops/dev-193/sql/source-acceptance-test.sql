-- Run only in nakgo-dev. Fixtures and all application writes roll back.
begin;
set local statement_timeout='12s';
set local lock_timeout='2s';

do $$
declare
  a uuid:=gen_random_uuid();
  b uuid:=gen_random_uuid();
  admin uuid;
  relation regclass;
  deletion_enabled boolean;
begin
  select m.user_id into strict admin from private.admin_members m
    join private.data_access_grants g on g.user_id=m.user_id and g.capability='privacy_cases'
    where m.active;
  if to_regclass('private.privacy_settings') is not null then
    execute 'select coalesce(bool_or(account_deletion_enabled),false) from private.privacy_settings' into deletion_enabled;
    if deletion_enabled then raise exception 'DEV account deletion is enabled';end if;
  end if;
  foreach relation in array array['private.privacy_requests'::regclass,'private.wa_sources'::regclass,
    'private.wa_drafts'::regclass,'private.wa_publication_permissions'::regclass] loop
    if not (select relrowsecurity from pg_class where oid=relation)
       or has_table_privilege('anon',relation,'SELECT')
       or has_table_privilege('authenticated',relation,'SELECT') then
      raise exception 'Unexpected source table access';
    end if;
  end loop;
  insert into auth.users(id,email_confirmed_at) values(a,now()),(b,now());
  perform set_config('test.source_actor',a::text,true);
  perform set_config('test.source_other',b::text,true);
  perform set_config('test.source_admin',admin::text,true);
end $$;

set local role authenticated;
do $$
declare
  r jsonb;
  id bigint;
begin
  perform set_config('request.jwt.claim.sub',current_setting('test.source_actor'),true);
  r:=public.nakgo_privacy_request('deletion');
  id:=(r->>'id')::bigint;
  if id is null or r is distinct from public.nakgo_privacy_request('deletion')
     or jsonb_array_length(public.nakgo_privacy_requests())<>1 then
    raise exception 'Own request or idempotency failed';
  end if;
  begin
    perform public.nakgo_admin_tools('privacy','{}');
    raise exception 'Normal user reached private queue';
  exception when insufficient_privilege then null;
  end;
  if has_function_privilege(current_user,'public.nakgo_wa_claim()','EXECUTE') then
    raise exception 'Normal user reached WhatsApp queue';
  end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.source_other'),true);
  if public.nakgo_privacy_requests() is distinct from '[]'::jsonb then
    raise exception 'Cross-account request visible';
  end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.source_admin'),true);
  if not exists(select 1 from jsonb_array_elements(public.nakgo_admin_tools('privacy','{}')) x
    where (x->>'id')::bigint=id) then
    raise exception 'Synthetic request missing from admin queue';
  end if;
  begin
    perform public.nakgo_privacy_resolve(id,0,'completed','DEV rollback fixture');
    raise exception 'DEV deletion allowed';
  exception when insufficient_privilege then null;
  end;
  perform public.nakgo_admin_tools('resolve',jsonb_build_object(
    'id',id,'revision',0,'status','reviewing','reason','DEV rollback fixture'));
  begin
    perform public.nakgo_admin_tools('resolve',jsonb_build_object(
      'id',id,'revision',0,'status','rejected','reason','DEV rollback fixture'));
    raise exception 'Stale privacy decision accepted';
  exception when sqlstate 'PT409' or serialization_failure then null;
  end;
  perform set_config('request.jwt.claim.sub',current_setting('test.source_actor'),true);
  if public.nakgo_privacy_requests()#>>'{0,status}' is distinct from 'reviewing' then
    raise exception 'Status did not return to subject';
  end if;
end $$;
reset role;

do $$
declare
  msg text:='dev-source-test-'||gen_random_uuid()::text;
  worker_role name;
  payload jsonb;
  test_source_id bigint;
  test_lease uuid:=gen_random_uuid();
  published bigint;
  fields constant jsonb:='{"kind":"load","from":{"city":"Ankara"},"destinations":[{"city":"Bursa"}],"vehicle":"Tır","body":"Tenteli","amount":17.35,"cargo":"DEV rollback fixture","timing":"Bugün","contactPhone":"+905000000099"}';
begin
  worker_role:=case when to_regclass('private.wa_intake_settings') is null then 'service_role' else 'nakgo_wa_worker' end;
  payload:=jsonb_build_array(jsonb_build_object('messageId',msg,'text','DEV rollback fixture',
    'fromPhone','+905000000001','timestamp',extract(epoch from now())));
  if to_regclass('private.wa_intake_settings') is not null then
    execute format('set local role %I',worker_role);
    begin
      perform public.nakgo_wa_ingest(payload);
      raise exception 'Intake is enabled by default';
    exception when sqlstate 'PT503' then null;
    end;
    reset role;
    update private.wa_intake_settings set enabled=true where id;
  end if;
  execute format('set local role %I',worker_role);
  if public.nakgo_wa_ingest(payload)<>1 or public.nakgo_wa_ingest(payload)<>0 then
    raise exception 'WhatsApp ingress was not idempotent';
  end if;
  reset role;
  update private.wa_sources s set state='processing',attempts=1,lease=test_lease,
    lease_until=statement_timestamp()+interval '2 minutes'
    where s.message_id=msg returning s.id into strict test_source_id;
  execute format('set local role %I',worker_role);
  perform public.nakgo_wa_finish(test_source_id,test_lease,jsonb_build_array(jsonb_build_object(
    'fields',fields,'issues','[]'::jsonb,'fingerprint',repeat('e',64),'confidence',1)));
  reset role;
  if exists(select 1 from private.wa_drafts d where d.source_id=test_source_id and d.listing_id is not null) then
    raise exception 'Published without permission';
  end if;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',current_setting('test.source_admin'),true);
  if public.nakgo_wa_permission(msg,'+905000000001','DEV rollback fixture',now()+interval '12 hours',true)<>0 then
    raise exception 'Sender was treated as the listing phone';
  end if;
  if public.nakgo_wa_permission(msg,'+905000000099','DEV rollback fixture',now()+interval '12 hours',true)<>1 then
    raise exception 'Eligible source did not auto-publish';
  end if;
  reset role;
  select l.id into strict published from private.wa_drafts d join public.listings l on l.id=d.listing_id
    where d.source_id=test_source_id and d.status='published' and l.status='active'
    and l.contact_phone='+905000000099'
    and l.expires_at=coalesce((to_jsonb(l)->>'published_at')::timestamptz,l.created_at)+interval '6 hours';
  set local role authenticated;
  if public.nakgo_admin_tools('sources',jsonb_build_object('ids',jsonb_build_array(published))) is distinct from jsonb_build_array(published) then
    raise exception 'Panel did not identify WhatsApp listing';
  end if;
  perform public.nakgo_wa_permission(msg,'+905000000099','DEV rollback fixture',now()+interval '12 hours',false);
  reset role;
  if exists(select 1 from public.listings l where l.id=published and l.status='active') then
    raise exception 'Revoked WhatsApp listing is still active';
  end if;
end $$;
reset role;
select 'privacy-and-whatsapp-sources-verified' as result;
rollback;
