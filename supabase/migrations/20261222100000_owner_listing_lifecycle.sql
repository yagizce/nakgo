-- Owner-only v0 listing operations. The public feed and listings RLS remain unchanged.
begin;
create function private.owner_listing_v0(l public.listings) returns jsonb
language sql stable set search_path='' as $$
 select to_jsonb(result) from (select l.id,l.owner_id,l.kind,l.from_city,l.to_city,
  l.from_district,l.to_district,l.expires_at,l.vehicle,l.body,l.amount,l.cargo,l.note,
  l.available_on,l.available_until,l.available_time,l.loading_text,l.items,l.image_data,
  l.status,l.created_at,l.updated_at) result
$$;
revoke all on function private.owner_listing_v0(public.listings) from public,anon,authenticated;

create function public.nakgo_my_listings(p_before bigint default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid := auth.uid();
begin
 if actor is null or private.document_account_verified() is not true then
  raise exception 'Verified account required' using errcode='42501';
 end if;
 if p_before is not null and p_before<1 then
  raise exception 'Invalid cursor' using errcode='22023';
 end if;
 return (select coalesce(jsonb_agg(private.owner_listing_v0(l) order by l.id desc),'[]'::jsonb)
 from (select x.* from public.listings x
  where x.owner_id=actor and (p_before is null or x.id<p_before)
    and x.status in ('active','closed')
    and to_jsonb(x)->>'content_redacted_at' is null
    and to_jsonb(x)->>'redacted_at' is null
  order by x.id desc limit 50) l);
end $$;
revoke all on function public.nakgo_my_listings(bigint) from public,anon,authenticated;
grant execute on function public.nakgo_my_listings(bigint) to authenticated;

create function public.nakgo_listing_set_active(p_id bigint,p_active boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid := auth.uid();
 listing public.listings;
begin
 if p_active is null then raise exception 'Invalid status' using errcode='22023';end if;
 if actor is null or private.document_account_verified() is not true then
  raise exception 'Verified account required' using errcode='42501';
 end if;
 perform private.require_activity(actor);
 select * into listing from public.listings where id=p_id and owner_id=actor for update;
 if not found or to_jsonb(listing)->>'content_redacted_at' is not null
    or to_jsonb(listing)->>'redacted_at' is not null
    or listing.status not in ('active','closed')
    or exists(select 1 from private.listing_moderation where listing_id=p_id and removed)
    or exists(select 1 from private.wa_drafts where listing_id=p_id) then
  raise exception 'Listing unavailable' using errcode='42501';
 end if;
 if (p_active and (listing.status='closed' or listing.expires_at<=statement_timestamp()))
    or (not p_active and listing.status='active') then
  update public.listings set status=case when p_active then 'active' else 'closed' end
  where id=p_id and owner_id=actor returning * into listing;
 end if;
 return private.owner_listing_v0(listing);
end $$;
revoke all on function public.nakgo_listing_set_active(bigint,boolean) from public,anon,authenticated;
grant execute on function public.nakgo_listing_set_active(bigint,boolean) to authenticated;


create or replace function public.nakgo_listing_close(p_id bigint) returns jsonb
language sql set search_path='' as $$
 select public.nakgo_listing_set_active(p_id,false)
$$;
revoke all on function public.nakgo_listing_close(bigint) from public,anon,authenticated;
grant execute on function public.nakgo_listing_close(bigint) to authenticated;
do $$
begin
 if exists(select 1 from pg_roles where rolname='service_role') then
  revoke all on function private.owner_listing_v0(public.listings),
   public.nakgo_my_listings(bigint),public.nakgo_listing_set_active(bigint,boolean),
   public.nakgo_listing_close(bigint) from service_role;
 end if;
end $$;
commit;
