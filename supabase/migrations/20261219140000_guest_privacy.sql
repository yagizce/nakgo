-- Keep existing privileges, cursors, moderation and block filters. No free text for guests.
begin;
create or replace function public.nakgo_public_listings(p_before bigint default null)
returns table(id bigint, kind text, from_city text, to_city text, from_district text, to_district text, vehicle text, body text, amount numeric, cargo text, items jsonb, available_on date, available_until date, available_time text, loading_text text, status text, created_at timestamptz)
language sql stable security definer set search_path='' as $$
 select l.id,l.kind,l.from_city,l.to_city,null::text,null::text,l.vehicle,l.body,l.amount,
  case when l.kind='load' then 'Yük' else '' end,'[]'::jsonb,l.available_on,l.available_until,l.available_time,
  case when l.loading_text is null then null when lower(btrim(l.loading_text)) in ('bugün','yarın','bu hafta') then btrim(l.loading_text) else 'Detay için giriş yap' end,l.status,l.created_at
 from public.listings l
 where l.status='active' and l.expires_at>now()
  and (l.loading_text is not null or coalesce(l.available_until,l.available_on)>=(now() at time zone 'Europe/Istanbul')::date)
  and not exists(select 1 from private.listing_moderation m where m.listing_id=l.id and m.removed)
  and not private.account_suspended(l.owner_id)
  and not private.viewer_blocks_listing_owner(l.owner_id) and (p_before is null or l.id<p_before)
 order by l.id desc
 limit 50
$$;
create or replace function private.api_listing_json(l public.listings,p_member boolean,p_actor uuid,p_detail boolean) returns jsonb
language sql stable as $$
 select jsonb_build_object('id',l.id,'kind',l.kind,
   'from',jsonb_build_object('city',l.from_city,'district',case when p_member then l.from_district else null end),
   'to',jsonb_build_object('city',l.to_city,'district',case when p_member then l.to_district else null end),
   'vehicle',l.vehicle,'body',l.body,'amount',l.amount,'cargo',case when p_member then l.cargo else case when l.kind='load' then 'Yük' else '' end end,'items',case when p_member then l.items else '[]'::jsonb end,
   'date',jsonb_build_object('on',l.available_on,'until',l.available_until,'time',l.available_time,'text',case when p_member then l.loading_text else case when l.loading_text is null then null when lower(btrim(l.loading_text)) in ('bugün','yarın','bu hafta') then btrim(l.loading_text) else 'Detay için giriş yap' end end),
   'status',l.status,'created_at',private.api_ts(l.created_at),'has_photo',l.image_data<>'')
 ||case when p_member then jsonb_build_object('owner_label',l.owner_label,'note',l.note,'mine',l.owner_id=p_actor,
   'expires_at',private.api_ts(l.expires_at),'updated_at',private.api_ts(l.updated_at),'contact_allowed',l.contact_consent,
   'revision',case when l.owner_id=p_actor then l.revision end) else '{}'::jsonb end
 ||case when p_member and p_detail then jsonb_build_object('photo',nullif(l.image_data,'')) else '{}'::jsonb end $$;
commit;
