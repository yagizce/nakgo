-- DEV v0 owner-only close. Keep the existing SELECT and UPDATE policies.
create function public.nakgo_listing_close(p_id bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid := auth.uid();
 listing public.listings;
begin
 if actor is null or private.document_account_verified() is not true then
  raise exception 'Verified account required' using errcode='42501';
 end if;
 perform private.require_activity(actor);
 select * into listing from public.listings where id=p_id and owner_id=actor for update;
 if not found or listing.content_redacted_at is not null
    or listing.status not in ('active','closed')
    or exists(select 1 from private.listing_moderation where listing_id=p_id and removed)
    or private.wa_linked(p_id) then
  raise exception 'Listing unavailable' using errcode='42501';
 end if;
 if listing.status='active' then
  update public.listings set status='closed' where id=p_id and owner_id=actor returning * into listing;
 end if;
 return (
  select to_jsonb(result)
  from (select listing.id,listing.owner_id,listing.kind,listing.from_city,listing.to_city,
    listing.from_district,listing.to_district,listing.expires_at,listing.vehicle,listing.body,
    listing.amount,listing.cargo,listing.note,listing.available_on,listing.available_until,
    listing.available_time,listing.loading_text,listing.items,listing.image_data,
    listing.status,listing.created_at,listing.updated_at) result
 );
end $$;
revoke all on function public.nakgo_listing_close(bigint) from public,anon,authenticated,service_role;
grant execute on function public.nakgo_listing_close(bigint) to authenticated;
