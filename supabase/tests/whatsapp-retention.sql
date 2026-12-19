-- Synthetic data only. Never run on a live database.
begin;
do $compat$
declare u uuid:=gen_random_uuid(); l bigint; r bigint; s bigint; d bigint;
begin
 if not private.wa_link_held(-1) then raise exception 'unknown link';end if;
 if to_regclass('private.legal_holds') is null or not exists(
  select 1 from pg_constraint where conrelid='public.listings'::regclass and conname='listings_truck_capacity_required'
 ) then return;end if;
 insert into auth.users(id,email_confirmed_at) values(u,now());
 perform set_config('request.jwt.claim.sub',u::text,true);
 insert into public.listings(owner_id,owner_label,kind,from_city,to_city,vehicle,body,amount,cargo,loading_text,expires_at)
 values(u,'Test','load','Ankara','Bursa','Tır','Tenteli',null,'Palet','bugün',now()+interval '6 hours') returning id into l;
 insert into private.wa_sources(message_id,original_text,sent_at,received_at,state)
 values('held-source','synthetic',now(),now()-interval '73 hours','done') returning id into s;
 insert into private.wa_drafts(source_id,ordinal,fields,issues,confidence,fingerprint,listing_id)
 values(s,1,'{}','[]',1,repeat('b',64),l) returning id into d;
 if private.wa_retention_blocked(s) then raise exception 'unexpected hold';end if;
 insert into private.legal_records(policy,user_id,reason,opened_by,snapshot,snapshot_sha256)
 values('dispute',u,'synthetic',u,'{}',repeat('a',64)) returning id into r;
 insert into private.legal_holds(record_id,scope,user_id,reason,opened_by)
 values(r,'user',u,'synthetic',u);
 if not private.wa_retention_blocked(s) then raise exception 'user hold';end if;
 insert into private.wa_audit(draft_id,action,before_value) values(d,'save',jsonb_build_object('listing_id',l));
 update private.wa_drafts set listing_id=null where id=d;
 perform public.nakgo_wa_purge();
 if not exists(select 1 from private.wa_sources where id=s and original_text='synthetic')
 or not private.wa_retention_blocked(s) then raise exception 'historical hold';end if;
end $compat$;
insert into private.wa_sources(message_id,original_text,sent_at,received_at,state,retention_hold)
select 'archive-check-'||i,'synthetic',now(),now()-case when i=1 then interval '71 hours' else interval '72 hours' end,
 case i when 3 then 'pending' when 4 then 'processing' when 5 then 'failed' else 'done' end,i=6
from generate_series(1,6) i;
insert into private.wa_drafts(source_id,ordinal,fields,issues,confidence,fingerprint,created_at,legal_basis)
 select id,1,'{"contactPhone":"synthetic"}','[]',1,repeat('a',64),received_at,'permission' from private.wa_sources where message_id like 'archive-check-%';
insert into private.wa_audit(draft_id,action,before_value)
 select d.id,'save',to_jsonb(d) from private.wa_drafts d join private.wa_sources s on s.id=d.source_id where s.message_id='archive-check-2';
select public.nakgo_wa_purge();
select public.nakgo_wa_purge();
do $$ declare k bigint;begin
 if has_function_privilege('anon','public.nakgo_wa_purge()','execute') or has_function_privilege('authenticated','public.nakgo_wa_purge()','execute') then raise exception 'unsafe grant'; end if;
 if exists(select 1 from private.wa_sources where message_id like 'archive-check-%' and (original_text is null)<>(message_id='archive-check-2')) then raise exception 'source boundary';end if;
 select d.id into strict k from private.wa_drafts d join private.wa_sources s on s.id=d.source_id
 where s.message_id='archive-check-2' and d.status='purged' and d.fields='{}' and d.revision=1 and d.legal_basis='permission';
 if exists(select 1 from private.wa_drafts where id<>k and status='purged') then raise exception 'protected draft';end if;
 if not exists(select 1 from private.wa_audit where draft_id=k and not(before_value?'fields') and before_value->>'legal_basis'='permission') then raise exception 'audit';end if;
 if (select count(*) from private.wa_erasure_events where retain_until>=now()+interval '3 years')<>2 then raise exception 'evidence';end if;
 begin update private.wa_erasure_events set retain_until=now();raise exception 'evidence writable';exception when insufficient_privilege then null;end;
end $$;
rollback;
