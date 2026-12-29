-- Disposable migrated database. Exercise the actual private function and roll back.
begin;
do $$
declare
 u uuid:=gen_random_uuid(); label text; target bigint; listing bigint; tag text:=gen_random_uuid()::text;
 evidence_before jsonb; role_name text; legal_record bigint; hold_id bigint; hold_before jsonb;
 protected_before jsonb; source_before jsonb; eligible boolean;
begin
 if private.wa_redact_source(null) or private.wa_redact_source(-1) then raise exception 'Invalid target accepted';end if;
 foreach role_name in array array['anon','authenticated','nakgo_wa_worker','service_role'] loop
  if exists(select 1 from pg_roles where rolname=role_name) then
   if has_function_privilege(role_name,'private.wa_redact_source(bigint)','EXECUTE')
    or has_table_privilege(role_name,'private.wa_source_redaction_events','SELECT,INSERT,UPDATE,DELETE') then
    raise exception 'Unexpected redaction privilege';
   end if;
  end if;
 end loop;
 insert into auth.users(id,email_confirmed_at) values(u,now());
 perform set_config('request.jwt.claim.sub',u::text,true);
 insert into public.profiles(id,display_name,account_type) values(u,'Synthetic redaction','owner');
 insert into public.listings(owner_id,kind,from_city,to_city,vehicle,body,cargo,loading_text,owner_label,contact_phone,contact_consent)
 values(u,'load','Ankara','Bursa','Tır','Tenteli','Synthetic','Bugün','Test','+905000000099',true) returning id into listing;
 insert into private.legal_records(policy,listing_id,reason,opened_by,snapshot,snapshot_sha256)
 values('dispute',listing,'Synthetic',u,'{}',repeat('a',64)) returning id into legal_record;
 insert into private.legal_holds(record_id,scope,listing_id,reason,opened_by)
 values(legal_record,'listing',listing,'Synthetic',u) returning id into hold_id;
 select to_jsonb(h) into strict hold_before from private.legal_holds h where h.id=hold_id;
 for label in select unnest(array['due','young','pending','processing','failed','permission','linked','detached','fresh-draft',
    'active-permission','withdrawn','multiple','mixed-age','empty','stale-fields']) loop
  eligible:=label in ('due','multiple','empty','stale-fields');
  insert into private.wa_sources(message_id,sender,original_text,sent_at,received_at,state)
  values(tag||label,'+905000000099','synthetic',statement_timestamp()-interval '80 hours',
   statement_timestamp()-interval '72 hours'+case when label='young' then interval '1 microsecond' else interval '0' end,
   case when label in ('pending','processing','failed') then label else 'done' end) returning id into target;
  if label<>'empty' then
  insert into private.wa_drafts(source_id,ordinal,fields,issues,confidence,fingerprint,status,listing_id,created_at)
  values(target,1,'{"contactPhone":"+905000000099"}','["synthetic"]',1,repeat('a',64),
   case when label in ('linked','detached') then 'published' when label='withdrawn' then 'withdrawn'
    when label='stale-fields' then 'purged' else 'draft' end,
   case when label='linked' then listing end,
   statement_timestamp()-interval '72 hours'+case when label='fresh-draft' then interval '1 microsecond' else interval '0' end);
  end if;
  if label in ('multiple','mixed-age') then
   insert into private.wa_drafts(source_id,ordinal,fields,issues,confidence,fingerprint,status,created_at)
   values(target,2,'{"note":"synthetic"}','["synthetic"]',1,repeat('b',64),'rejected',
    statement_timestamp()-case when label='multiple' then interval '73 hours' else interval '1 hour' end);
  end if;
  if label in ('permission','active-permission') then
   insert into private.wa_publication_permissions(message_id,contact_phone,legal_basis,valid_until,granted_by,active)
   values(tag||label,'+905000000099','Synthetic evidence',now()+case when label='permission' then interval '-1 day' else interval '1 day' end,u,label='active-permission');
   select jsonb_agg(p order by p.message_id) into evidence_before from private.wa_publication_permissions p where p.message_id in (tag||'permission',tag||'active-permission');
  end if;
  select to_jsonb(s) into source_before from private.wa_sources s where id=target;
  select jsonb_agg(d order by d.id) into protected_before from private.wa_drafts d where source_id=target;
  if private.wa_redact_source(target) is distinct from eligible then raise exception 'Wrong redaction eligibility: %',label;end if;
  if private.wa_redact_source(target) then raise exception 'Redaction not idempotent';end if;
  if eligible then
   if not exists(select 1 from private.wa_sources s
    join private.wa_source_redaction_events e on e.source_id=s.id
    where s.id=target and s.sender is null and s.original_text is null and s.state='purged'
    and s.message_id=tag||label and e.draft_count=coalesce(jsonb_array_length(protected_before),0))
    or exists(select 1 from private.wa_drafts where source_id=target and (fields<>'{}' or issues<>'[]' or status<>'purged'))
    or (select count(*) from private.wa_drafts where source_id=target)<>coalesce(jsonb_array_length(protected_before),0)
    then raise exception 'Missing redaction or audit: %',label;end if;
  elsif (select to_jsonb(s) from private.wa_sources s where id=target) is distinct from source_before
   or (select jsonb_agg(d order by d.id) from private.wa_drafts d where source_id=target) is distinct from protected_before
   or exists(select 1 from private.wa_source_redaction_events where source_id=target) then
   raise exception 'Protected source modified: %',label;
  end if;
 end loop;
 if (select jsonb_agg(p order by p.message_id) from private.wa_publication_permissions p where p.message_id in (tag||'permission',tag||'active-permission')) is distinct from evidence_before
  or (select to_jsonb(h) from private.legal_holds h where h.id=hold_id) is distinct from hold_before
  or not exists(select 1 from public.listings where id=listing and contact_phone='+905000000099') then
  raise exception 'Permission or linked listing modified';
 end if;
end $$;
rollback;
