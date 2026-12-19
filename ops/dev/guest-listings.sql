-- Archive DEV only. No free-form listing text in the anonymous projection.
create function public.nakgo_public_listings(p_before bigint default null)
returns table(id bigint,kind text,from_city text,to_city text,vehicle text,body text,amount numeric,
 cargo text,available_on date,available_until date,available_time text,loading_text text,
 status text,created_at timestamptz,expires_at timestamptz)
language sql stable security definer set search_path='' as $$
 select l.id,l.kind,l.from_city,l.to_city,l.vehicle,l.body,l.amount,
 case when l.kind='load' then 'Yük' else '' end,
 l.available_on,l.available_until,
 case when l.available_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then l.available_time else '' end,
 case when l.loading_text is null then null when lower(btrim(l.loading_text)) in ('bugün','yarın','bu hafta') then btrim(l.loading_text) else 'Detay için giriş yap' end,
 l.status,l.published_at,least(l.expires_at,l.published_at+interval '6 hours')
 from public.listings l
 where l.status='active' and l.content_redacted_at is null
 and l.published_at<=statement_timestamp() and l.published_at>statement_timestamp()-interval '6 hours'
 and l.expires_at>statement_timestamp() and l.contact_consent and l.contact_phone is not null
 and (l.loading_text is not null or coalesce(l.available_until,l.available_on)>=(statement_timestamp() at time zone 'Europe/Istanbul')::date)
 and not private.account_suspended(l.owner_id)
 and not exists(select 1 from private.listing_moderation m where m.listing_id=l.id and m.removed)
 and not exists(select 1 from private.wa_drafts d where d.listing_id=l.id and
   (d.status<>'published' or not exists(select 1 from private.wa_sources s
    join private.wa_publication_permissions p on p.message_id=s.message_id
    where s.id=d.source_id and p.contact_phone=l.contact_phone and p.active and p.valid_until>statement_timestamp())))
 and (p_before is null or l.id<p_before) order by l.id desc limit 50
$$;
revoke all on function public.nakgo_public_listings(bigint) from public,anon,authenticated;
grant execute on function public.nakgo_public_listings(bigint) to anon,authenticated;
