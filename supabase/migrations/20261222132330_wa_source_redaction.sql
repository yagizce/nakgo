-- Manual, exact-source redaction. No scheduler or external execution grant.
begin;
set local lock_timeout='5s';

create table private.wa_source_redaction_events (
 source_id bigint primary key references private.wa_sources(id),
 redacted_at timestamptz not null default statement_timestamp(),
 draft_count integer not null check (draft_count>=0)
);
alter table private.wa_source_redaction_events enable row level security;
revoke all on private.wa_source_redaction_events from public,anon,authenticated;

create function private.wa_redact_source(p_source_id bigint) returns boolean
language plpgsql set search_path='' as $$
declare source private.wa_sources; count_drafts integer;
begin
 select * into source from private.wa_sources where id=p_source_id and state='done';
 if not found then return false;end if;
 -- Serialize with the permission RPC before rechecking the source and its evidence.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(source.message_id,6104));
 select * into source from private.wa_sources where id=p_source_id for update;
 if not found or source.state<>'done'
  or source.received_at>statement_timestamp()-interval '72 hours'
  or (source.sender is null and source.original_text is null)
  or exists(select 1 from private.wa_publication_permissions p where p.message_id=source.message_id)
  or exists(select 1 from private.wa_drafts d where d.source_id=source.id and (
   d.created_at>statement_timestamp()-interval '72 hours'
   or d.listing_id is not null or d.status not in ('draft','rejected','purged')
  )) then return false;end if;

 update private.wa_sources set sender=null,original_text=null,state='purged' where id=source.id;
 update private.wa_drafts set fields='{}',issues='[]',status='purged'
 where source_id=source.id and (status<>'purged' or fields<>'{}'::jsonb or issues<>'[]'::jsonb);
 get diagnostics count_drafts=row_count;
 insert into private.wa_source_redaction_events(source_id,draft_count) values(source.id,count_drafts);
 return true;
end $$;
revoke all on function private.wa_redact_source(bigint) from public,anon,authenticated,nakgo_wa_worker;
do $$begin
 if exists(select 1 from pg_roles where rolname='service_role') then
  revoke all on private.wa_source_redaction_events from service_role;
  revoke all on function private.wa_redact_source(bigint) from service_role;
 end if;
end$$;
commit;
