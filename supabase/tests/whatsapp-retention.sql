-- Synthetic data only. Never run on a live database.
begin;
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
