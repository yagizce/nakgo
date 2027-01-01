-- WhatsApp data sources and permission-gated publication. Intake starts disabled.
begin;
set local lock_timeout='5s';

create table private.wa_intake_settings (
 id boolean primary key check(id),
 enabled boolean not null default false
);
insert into private.wa_intake_settings(id) values(true);

create table private.wa_sources (
 id bigint generated always as identity primary key,
 message_id text not null unique check(length(message_id) between 1 and 256),
 sender text,
 original_text text check(original_text is null or length(original_text) between 1 and 4096),
 sent_at timestamptz not null,
 received_at timestamptz not null default now(),
 state text not null default 'pending' check(state in ('pending','processing','done','failed','purged')),
 attempts integer not null default 0,
 lease uuid,
 lease_until timestamptz,
 next_attempt timestamptz not null default now()
);
create index wa_pending on private.wa_sources(next_attempt,id) where state='pending' and attempts<8;
create index wa_processing on private.wa_sources(lease_until,id) where state='processing' and attempts<8;

create table private.wa_drafts (
 id bigint generated always as identity primary key,
 source_id bigint not null references private.wa_sources(id),
 ordinal integer not null,
 fields jsonb not null,
 issues jsonb not null,
 confidence numeric not null check(confidence between 0 and 1),
 fingerprint text not null,
 status text not null default 'draft' check(status in ('draft','published','rejected','withdrawn','purged')),
 listing_id bigint references public.listings(id) on delete set null,
 created_at timestamptz not null default now(),
 unique(source_id,ordinal)
);
create unique index wa_listing_source on private.wa_drafts(listing_id) where listing_id is not null;
create index wa_draft_fingerprint on private.wa_drafts(fingerprint);
create table private.wa_publication_permissions (
 message_id text primary key check(length(message_id) between 1 and 256),
 contact_phone text not null check(contact_phone ~ '^\+90[235][0-9]{9}$'),
 legal_basis text not null check(length(legal_basis) between 10 and 1000),
 valid_until timestamptz not null,
 granted_by uuid not null references auth.users(id),
 active boolean not null,
 updated_at timestamptz not null default now()
);
create table private.wa_publication_keys (
 fingerprint text primary key,
 listing_id bigint not null references public.listings(id) on delete cascade
);

alter table private.wa_intake_settings enable row level security;
alter table private.wa_sources enable row level security;
alter table private.wa_drafts enable row level security;
alter table private.wa_publication_permissions enable row level security;
alter table private.wa_publication_keys enable row level security;
revoke all on private.wa_intake_settings,private.wa_sources,private.wa_drafts,private.wa_publication_permissions,private.wa_publication_keys from public,anon,authenticated;

create function private.wa_normalize_phone(raw text) returns text
language sql immutable strict set search_path='' as $$
 with cleaned as (select regexp_replace(btrim(raw),'[[:space:]().-]','','g') as value),
 normalized as (select case
  when value ~ '^([+]90|0090|90)?0?[235][0-9]{9}$' then '+90'||right(value,10)
 end as value from cleaned)
 select value from normalized
$$;

create function private.wa_safe_note(raw text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 with allowed as (
   select label,min(pos) as first_pos
   from unnest(string_to_array(raw,E'\n')) with ordinality as lines(line,pos)
   join unnest(array['Yandan yükleme','Üstten yükleme','Arkadan yükleme','Elden yükleme',
     'Forklift var','Forklift yok','Vinç gerekli','Randevulu teslimat','Tek noktada boşaltma',
     'Branda gerekli','Palet değişimi var','Palet değişimi yok']) as labels(label)
   on lower(translate(btrim(line,E' \t\r.!'),'İIŞÜĞÖÇ','iışüğöç'))=lower(label)
   group by label
 )
 select coalesce(string_agg(label,E'\n' order by first_pos),'') from allowed
$function$;

-- Expiry is assigned by the existing listing contract. A row lock orders concurrent grant/revoke and publication.
create function private.wa_auto_publish(p_message text) returns integer
language plpgsql security definer set search_path='' as $$
declare
 s private.wa_sources; p private.wa_publication_permissions; d private.wa_drafts;
 f jsonb; k text; key_id bigint; new_id bigint; n integer:=0;
 actor_before text:=current_setting('request.jwt.claim.sub',true);
 claims_before text:=current_setting('request.jwt.claims',true);
begin
 if not exists(select 1 from private.wa_intake_settings where id and enabled) then return 0;end if;
 select * into p from private.wa_publication_permissions where message_id=p_message
  and active and valid_until>=statement_timestamp()+interval '6 hours' for share;
 if not found then return 0;end if;
 select * into s from private.wa_sources where message_id=p_message and state='done';
 if not found then return 0;end if;
 perform set_config('request.jwt.claim.sub',p.granted_by::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',p.granted_by,'role','authenticated')::text,true);
 if private.is_nakgo_admin() and (select count(*) from private.admin_members where active)=1 then
  for d in select * from private.wa_drafts where source_id=s.id and status='draft' order by id for update loop
   f:=d.fields;
   if d.issues<>'[]'::jsonb or d.confidence<1
    or private.wa_normalize_phone(f->>'contactPhone') is distinct from p.contact_phone
    or jsonb_typeof(f->'destinations') is distinct from 'array' then continue;end if;
   if jsonb_array_length(f->'destinations')<>1 or f->>'kind' is null or f->>'kind' not in ('load','truck')
    or f#>>'{from,city}' is null or f#>>'{destinations,0,city}' is null
    or f#>>'{from,city}'=f#>>'{destinations,0,city}'
    or (f->>'kind'='load' and coalesce(length(btrim(f->>'timing')),0) not between 1 and 32)
    or (f->>'kind'='truck' and (nullif(f->>'availableOn','') is null or f->>'amount' is null)) then continue;end if;
   -- Only catalog facts reach the listing, not raw messages, names, or free-text notes.
   k:=encode(sha256(convert_to(jsonb_build_array(f->>'kind',f#>>'{from,city}',f#>>'{destinations,0,city}',
    f->>'vehicle',f->>'body',f->>'amount',f->>'cargo',f->>'timing',f->>'availableOn',f->>'availableUntil',p.contact_phone)::text,'UTF8')),'hex');
   perform pg_advisory_xact_lock(hashtextextended(k,6105));
   select x.listing_id into key_id from private.wa_publication_keys x join public.listings l on l.id=x.listing_id
    where x.fingerprint=k and l.status='active' and l.expires_at>statement_timestamp();
   if found then continue;end if;
   begin
    perform private.require_activity(p.granted_by);
    insert into public.listings(owner_id,kind,from_city,to_city,vehicle,body,amount,cargo,note,owner_label,
     loading_text,available_on,available_until,available_time,items,contact_phone,contact_consent,expires_at)
    values(p.granted_by,f->>'kind',f#>>'{from,city}',f#>>'{destinations,0,city}',f->>'vehicle',f->>'body',
     (f->>'amount')::numeric,case when f->>'kind'='load' then f->>'cargo' else '' end,
     case when p_message ~ '^group-[a-f0-9]{64}$' then private.wa_safe_note(f->>'publicNote') else '' end,'İlan sahibi',
     case when f->>'kind'='load' then f->>'timing' end,
     case when f->>'kind'='truck' then (f->>'availableOn')::date end,
     case when f->>'kind'='truck' then nullif(f->>'availableUntil','')::date end,
     case when f->>'kind'='truck' then coalesce(f->>'availableTime','') else '' end,
     '[]'::jsonb,p.contact_phone,true,statement_timestamp()+interval '6 hours')
    returning id into new_id;
    update private.wa_drafts set status='published',listing_id=new_id where id=d.id;
    insert into private.wa_publication_keys values(k,new_id)
     on conflict(fingerprint) do update set listing_id=excluded.listing_id;
    insert into private.admin_audit(actor_id,target,action,reason,revision)
     values(p.granted_by,'wa-listing:'||new_id,'publish',p.legal_basis,0);
    n:=n+1;
   exception when check_violation or not_null_violation or data_exception or insufficient_privilege or sqlstate 'PT503' then
    -- Keep the private record when a candidate fails current publishing rules.
    null;
   end;
  end loop;
 end if;
 perform set_config('request.jwt.claim.sub',coalesce(actor_before,''),true);
 perform set_config('request.jwt.claims',coalesce(claims_before,''),true);
 return n;
end $$;

create function public.nakgo_wa_ingest(p_messages jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m jsonb; n integer:=0; changed integer;
begin
 if not exists(select 1 from private.wa_intake_settings where id and enabled) then
  raise exception 'WhatsApp intake disabled' using errcode='PT503';
 end if;
 if jsonb_typeof(p_messages) is distinct from 'array' or jsonb_array_length(p_messages)>100 then raise exception 'Invalid batch'; end if;
 for m in select value from jsonb_array_elements(p_messages) loop
  if m->>'messageId' is null or m->>'text' is null or m->>'fromPhone' is null or m->>'timestamp' is null or not (m->>'fromPhone' ~ '^\+[1-9][0-9]{7,14}$') or (m->>'timestamp')::numeric<=0 then raise exception 'Invalid message'; end if;
  insert into private.wa_sources(message_id,sender,original_text,sent_at) values(m->>'messageId',m->>'fromPhone',m->>'text',to_timestamp((m->>'timestamp')::double precision)) on conflict(message_id) do nothing;
  get diagnostics changed=row_count;n:=n+changed;
 end loop;return n;
end $function$;

create function public.nakgo_wa_claim()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s private.wa_sources;
begin
 if not exists(select 1 from private.wa_intake_settings where id and enabled) then return null;end if;
 -- Recover expired leases without scanning every already-completed source.
 select * into s from private.wa_sources where state='processing' and lease_until<now() and attempts<8
  order by lease_until,id for update skip locked limit 1;
 if not found then
  select * into s from private.wa_sources where state='pending' and next_attempt<=now() and attempts<8
   order by next_attempt,id for update skip locked limit 1;
 end if;
 if not found then return null;end if;
 update private.wa_sources set state='processing',attempts=attempts+1,lease=gen_random_uuid(),lease_until=now()+interval '2 minutes'
  where id=s.id returning * into s;
 return jsonb_build_object('id',s.id,'lease',s.lease,'text',s.original_text);
end $function$;

create function public.nakgo_wa_finish(p_id bigint, p_lease uuid, p_drafts jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s private.wa_sources; d jsonb; i integer:=0;
begin
 if not exists(select 1 from private.wa_intake_settings where id and enabled) then
  raise exception 'WhatsApp intake disabled' using errcode='PT503';
 end if;
 select * into s from private.wa_sources where id=p_id for update;
 if not found or p_lease is null or s.state is distinct from 'processing' or s.lease is distinct from p_lease or coalesce(s.lease_until<=now(),true) then raise exception 'Stale lease' using errcode='40001'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(s.message_id,6104));
 if jsonb_typeof(p_drafts) is distinct from 'array' or jsonb_array_length(p_drafts) not between 1 and 30 then raise exception 'Invalid drafts';end if;
 for d in select value from jsonb_array_elements(p_drafts) loop
  if jsonb_typeof(d->'fields') is distinct from 'object' or jsonb_typeof(d->'issues') is distinct from 'array' or length(d->>'fingerprint')<>64 then raise exception 'Invalid draft';end if;
  i:=i+1;insert into private.wa_drafts(source_id,ordinal,fields,issues,confidence,fingerprint) values(p_id,i,d->'fields',d->'issues',(d->>'confidence')::numeric,d->>'fingerprint');
 end loop;
 update private.wa_sources set state='done',lease=null,lease_until=null where id=p_id;
 perform private.wa_auto_publish(s.message_id);
end $function$;

create function public.nakgo_wa_fail(p_id bigint, p_lease uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 update private.wa_sources set state=case when attempts>=8 then 'failed' else 'pending' end,next_attempt=now()+least(attempts*attempts,60)*interval '1 minute',lease=null,lease_until=null where id=p_id and lease=p_lease and state='processing';
end $function$;

create function public.nakgo_wa_permission(p_message_id text,p_phone text,p_basis text,p_until timestamptz,p_active boolean)
returns integer language plpgsql security definer set search_path='' as $$
declare phone text:=private.wa_normalize_phone(p_phone);
begin
 if not private.is_nakgo_admin() or (select count(*) from private.admin_members where active)<>1 then
  raise exception 'Admin required' using errcode='42501';end if;
 perform private.require_activity(auth.uid());
 if coalesce(length(btrim(p_message_id)),0) not between 1 and 256 or phone is null
  or coalesce(length(btrim(p_basis)),0) not between 10 and 1000 or p_until is null or p_active is null
  or (p_active and (p_until<=statement_timestamp() or p_until>statement_timestamp()+interval '30 days')) then
  raise exception 'Invalid documented permission' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_message_id,6104));
 insert into private.wa_publication_permissions values(p_message_id,phone,btrim(p_basis),p_until,auth.uid(),p_active,now())
 on conflict(message_id) do update set contact_phone=excluded.contact_phone,legal_basis=excluded.legal_basis,
  valid_until=excluded.valid_until,granted_by=excluded.granted_by,active=excluded.active,updated_at=now();
 with closed as (
  update public.listings l set status='closed',contact_consent=false
   from private.wa_drafts d join private.wa_sources s on s.id=d.source_id
   where d.listing_id=l.id and s.message_id=p_message_id and d.status='published'
    and (not p_active or l.contact_phone is distinct from phone or l.expires_at>p_until)
   returning l.id
 )
 update private.wa_drafts set status='withdrawn' where listing_id in (select id from closed);
 insert into private.admin_audit(actor_id,target,action,reason,revision)
  values(auth.uid(),'wa-permission:'||p_message_id,case when p_active then 'grant' else 'revoke' end,btrim(p_basis),0);
 return case when p_active then private.wa_auto_publish(p_message_id) else 0 end;
end $$;

-- v0 and v1 writes share this table. Protect the linkage regardless of the API used.
create function private.wa_listing_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from private.wa_drafts where listing_id=old.id)
  and old.redacted_at is null and new.redacted_at is null and new.status='active'
  and (to_jsonb(old)-array['owner_suspended','updated_at','revision'])
      is distinct from (to_jsonb(new)-array['owner_suspended','updated_at','revision']) then
  raise exception 'WhatsApp source permission required' using errcode='42501';
 end if;
 return new;
end $$;
create trigger wa_listing_review before update on public.listings
 for each row execute function private.wa_listing_guard();

revoke all on function private.wa_normalize_phone(text),private.wa_safe_note(text),private.wa_auto_publish(text),
 private.wa_listing_guard(),public.nakgo_wa_ingest(jsonb),public.nakgo_wa_claim(),
 public.nakgo_wa_finish(bigint,uuid,jsonb),public.nakgo_wa_fail(bigint,uuid),
 public.nakgo_wa_permission(text,text,text,timestamptz,boolean) from public,anon,authenticated;
grant execute on function public.nakgo_wa_permission(text,text,text,timestamptz,boolean) to authenticated;
do $$begin
 if exists(select 1 from pg_roles where rolname='nakgo_wa_worker') then
  if exists(select 1 from pg_roles where rolname='nakgo_wa_worker'
      and (rolcanlogin or rolsuper or rolbypassrls or rolcreatedb or rolcreaterole or rolreplication or rolinherit))
   or exists(select 1 from pg_auth_members where member='nakgo_wa_worker'::regrole) then
   raise exception 'Unexpected WhatsApp worker role';
  end if;
 else
  create role nakgo_wa_worker nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls noreplication;
 end if;
 grant usage on schema public to nakgo_wa_worker;
 grant execute on function public.nakgo_wa_ingest(jsonb),public.nakgo_wa_claim(),public.nakgo_wa_finish(bigint,uuid,jsonb),
  public.nakgo_wa_fail(bigint,uuid) to nakgo_wa_worker;
 if exists(select 1 from pg_roles where rolname='service_role') then
  revoke all on private.wa_intake_settings,private.wa_sources,private.wa_drafts,private.wa_publication_permissions,private.wa_publication_keys from service_role;
  revoke all on function private.wa_normalize_phone(text),private.wa_safe_note(text),private.wa_auto_publish(text),
   private.wa_listing_guard(),public.nakgo_wa_permission(text,text,text,timestamptz,boolean) from service_role;
  revoke all on function public.nakgo_wa_ingest(jsonb),public.nakgo_wa_claim(),public.nakgo_wa_finish(bigint,uuid,jsonb),
   public.nakgo_wa_fail(bigint,uuid) from service_role;
 end if;
end$$;
commit;
