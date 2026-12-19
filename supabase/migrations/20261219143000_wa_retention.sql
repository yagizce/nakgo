-- Inactive by default: existing worker purge flag remains false.
begin;
-- In the combined schema #193 makes weight optional for loads only.
-- Keep the older review branch's constraint intact when run on its own.
do $compat$
begin
 if exists(select 1 from pg_constraint where conrelid='public.listings'::regclass
           and conname='listings_truck_capacity_required' and convalidated) then
  alter table public.listings drop constraint listings_amount_check,
   add constraint listings_amount_check check (
    (amount is null and kind='load') or
    (amount is not null and amount>0 and amount<=9007199254740991));
 end if;
end $compat$;
create table private.wa_erasure_events (
 id bigint generated always as identity primary key,
 object_kind text not null check(object_kind in ('source','draft')),
 object_id bigint not null,
 performed_at timestamptz not null default statement_timestamp(),
 retain_until timestamptz not null default statement_timestamp()+interval '3 years',
 unique(object_kind,object_id)
);
alter table private.wa_erasure_events enable row level security;
revoke all on private.wa_erasure_events from public,anon,authenticated;
create function private.wa_guard_event() returns trigger
language plpgsql set search_path='' as $$
begin
 if tg_op='UPDATE' or old.retain_until>statement_timestamp() then
 raise exception 'Erasure evidence retention' using errcode='42501';end if;
 return old;
end $$;
revoke all on function private.wa_guard_event() from public,anon,authenticated;
create trigger protect_wa_erasure_event before update or delete on private.wa_erasure_events
 for each row execute function private.wa_guard_event();
-- Explicit source holds and links in historical reviews protect the entire message.
alter table private.wa_sources add column retention_hold boolean not null default false;
-- Legacy review installations have no legal archive. Fail closed for links
-- with no verifiable owner or no hold registry.
create function private.wa_link_held(p_listing bigint) returns boolean
language plpgsql stable set search_path='' as $$
declare actor uuid;
begin
 select owner_id into actor from public.listings where id=p_listing;
 if actor is null or to_regclass('private.legal_holds') is null then return true;end if;
 return exists(select 1 from private.legal_holds h where h.released_at is null
  and (h.listing_id=p_listing or h.user_id=actor));
end $$;
revoke all on function private.wa_link_held(bigint) from public,anon,authenticated;
create function private.wa_retention_blocked(p_source bigint) returns boolean
language sql stable set search_path='' as $$
 with links as (
   select d.listing_id id from private.wa_drafts d where d.source_id=p_source and d.listing_id is not null
   union
   select v.id::bigint from private.wa_drafts d join private.wa_audit a on a.draft_id=d.id
    cross join lateral (values(a.before_value->>'listing_id'),(a.after_value->>'listing_id')) v(id)
    where d.source_id=p_source and v.id is not null
 )
 select exists(select 1 from private.wa_sources where id=p_source and retention_hold)
 or exists(select 1 from links x where
    private.wa_link_held(x.id)
    or exists(select 1 from private.listing_moderation where listing_id=x.id)
    or exists(select 1 from public.transport_jobs where listing_id=x.id)
    or exists(select 1 from public.listing_conversations where listing_id=x.id))
$$;
revoke all on function private.wa_retention_blocked(bigint) from public,anon,authenticated;
create or replace function public.nakgo_wa_purge() returns void
language plpgsql security definer set search_path='' as $$
declare s private.wa_sources; d private.wa_drafts;
begin
 if not pg_try_advisory_xact_lock(6104,31) then return;end if;
 -- Completed input has a bounded 72h troubleshooting window. Pending, leased
 -- and failed work is never silently discarded. Legal evidence remains held.
 for s in select * from private.wa_sources w where state in ('done','purged')
 and (original_text is not null or sender is not null or exists(
 select 1 from private.wa_drafts x left join public.listings l on l.id=x.listing_id
 where x.source_id=w.id and x.status<>'purged' and
 ((x.listing_id is null and x.created_at<=statement_timestamp()-interval '72 hours') or l.redacted_at is not null)))
 and not private.wa_retention_blocked(w.id)
 and (received_at<=statement_timestamp()-interval '72 hours' or exists(
 select 1 from private.wa_drafts x join public.listings l on l.id=x.listing_id
 where x.source_id=w.id and l.redacted_at is not null))
 order by id for update skip locked limit 100 loop
  perform 1 from private.wa_drafts where source_id=s.id order by id for update;
  if private.wa_retention_blocked(s.id) then continue;end if;
  -- A multi-ad message is cleared only when every candidate's temporary window
  -- has ended or its published content has already been redacted.
  if s.received_at<=statement_timestamp()-interval '72 hours' or not exists(
   select 1 from private.wa_drafts x left join public.listings l on l.id=x.listing_id
   where x.source_id=s.id and x.status<>'purged' and l.redacted_at is null) then
   if s.original_text is not null or s.sender is not null then
    insert into private.wa_erasure_events(object_kind,object_id) values('source',s.id) on conflict do nothing;
   end if;
   update private.wa_sources set original_text=null,sender=null where id=s.id;
  end if;
  for d in select * from private.wa_drafts x where source_id=s.id and status<>'purged'
   and ((listing_id is null and created_at<=statement_timestamp()-interval '72 hours')
    or exists(select 1 from public.listings l where l.id=x.listing_id and l.redacted_at is not null))
   for update loop
   -- Keep action/revision evidence without a duplicate of erased content.
   update private.wa_audit set
    before_value=jsonb_build_object('revision',before_value->'revision','status',before_value->'status','listing_id',before_value->'listing_id','legal_basis',before_value->'legal_basis'),
    after_value=jsonb_build_object('revision',after_value->'revision','status',after_value->'status','listing_id',after_value->'listing_id','legal_basis',after_value->'legal_basis')
    where draft_id=d.id;
   insert into private.wa_erasure_events(object_kind,object_id) values('draft',d.id) on conflict do nothing;
   update private.wa_drafts set fields='{}',issues='[]',status='purged',revision=revision+1 where id=d.id;
  end loop;
 end loop;
end $$;
create or replace function public.nakgo_wa_detail(p_id bigint) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare d private.wa_drafts; result jsonb;
begin
 perform private.wa_admin();select * into d from private.wa_drafts where id=p_id;
 if not found or d.status='purged' then raise exception 'Not found';end if;
 select to_jsonb(d)||jsonb_build_object('source',jsonb_build_object('text',s.original_text,'receivedAt',s.received_at,'sentAt',s.sent_at),
 'similar',(select coalesce(jsonb_agg(x.id),'[]') from (select id from private.wa_drafts where fingerprint=d.fingerprint and id<>d.id and status<>'purged' limit 20) x),
 'audit',(select coalesce(jsonb_agg(to_jsonb(a)),'[]') from (select actor,action,before_value,after_value,created_at from private.wa_audit where draft_id=d.id order by id desc limit 50) a)) into result from private.wa_sources s where s.id=d.source_id;
 return result;
end $$;
commit;
