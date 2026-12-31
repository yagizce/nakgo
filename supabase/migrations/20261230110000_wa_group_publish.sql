-- Only the permission-gated publisher supplies this column. No client grants.
begin;
set local lock_timeout='5s';
-- Private source identifiers, never group names, sender IDs or phone numbers.
create table private.wa_groups (
 id bigint generated always as identity primary key,
 source_key text unique not null check(source_key ~ '^[0-9a-f]{64}$'),
 paused boolean not null default false,
 revision bigint not null default 0
);
alter table private.wa_groups enable row level security;
revoke all on private.wa_groups from public,anon,authenticated;
alter table private.wa_sources add column group_ref bigint references private.wa_groups(id);
create index wa_group_received on private.wa_sources(group_ref,received_at);

create function public.nakgo_wa_admin(p_group bigint default null,p_revision bigint default null,p_pause boolean default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare since timestamptz:=statement_timestamp()-interval '30 days';
begin
 if private.is_nakgo_admin() is not true or (select count(*) from private.admin_members where active)<>1 then
  raise exception 'Admin required' using errcode='42501';
 end if;
 if p_group is not null or p_revision is not null or p_pause is not null then
  perform private.require_activity(auth.uid());
  update private.wa_groups set paused=p_pause,revision=revision+1
   where id=p_group and revision=p_revision and paused<>p_pause;
  if not found then raise exception 'Refresh group' using errcode='40001';end if;
  insert into private.panel_log(actor,operation,target,reason) values(auth.uid(),
    case when p_pause then 'wa_pause' else 'wa_resume' end,'wa-group:'||p_group,'WhatsApp yönetimi');
  -- Never grant a permission, close a listing or replay the queue here.
  return jsonb_build_object('updated',true);
 end if;
 return jsonb_build_object(
  'enabled',(select enabled from private.wa_intake_settings where id),
  'sources',(select count(*) from private.wa_sources where received_at>=since),
  'failed',(select count(*) from private.wa_sources where received_at>=since and state='failed'),
  'drafts',(select count(*) from private.wa_drafts where created_at>=since and status='draft'),
  'published',(select count(*) from private.wa_drafts where created_at>=since and status='published'),
  'rejected',(select count(*) from private.wa_drafts where created_at>=since and status='rejected'),
  'duplicates',(select count(*)-count(distinct fingerprint) from private.wa_drafts where created_at>=since and status<>'purged' and nullif(fingerprint,'') is not null),
  'groups',coalesce((select jsonb_agg(jsonb_build_object('id',g.id::text,'revision',g.revision::text,
    'paused',g.paused,'received',s.n,'last',s.latest) order by g.id)
    from private.wa_groups g cross join lateral (
     select count(*) n,max(received_at) latest from private.wa_sources where group_ref=g.id and received_at>=since
    ) s),'[]'::jsonb));
end $$;
revoke all on function public.nakgo_wa_admin(bigint,bigint,boolean) from public,anon;
grant execute on function public.nakgo_wa_admin(bigint,bigint,boolean) to authenticated;
alter table public.listings add column wa_imported boolean not null default false;
do $$ begin
 if exists(select 1 from unnest(array['anon','authenticated']) r
    where has_column_privilege(r,'public.listings','wa_imported','INSERT,UPDATE')) then
  raise exception 'Unsafe listing column privileges';
 end if;
end $$;
-- Empty strings preserve existing feed predicates and API string types.
do $constraints$
declare rule_name text; predicate text;
begin
 foreach rule_name in array array['listings_vehicle_check','listings_body_check','listings_check2','listings_loading_text_valid'] loop
  select pg_get_expr(conbin,conrelid) into strict predicate from pg_constraint
   where conrelid='public.listings'::regclass and conname=rule_name and contype='c';
  execute format('alter table public.listings drop constraint %I, add constraint %I check ((%s) or (wa_imported and kind=''load'' and %s))',
   rule_name,rule_name,predicate,case rule_name
    when 'listings_vehicle_check' then 'vehicle='''''
    when 'listings_body_check' then 'body='''''
    when 'listings_check2' then 'cargo='''''
    else 'loading_text is not null and loading_text='''' and available_on is null and available_until is null and available_time='''''
   end);
 end loop;
end $constraints$;
create or replace function private.wa_safe_note(raw text)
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
     'Branda gerekli','Palet değişimi var','Palet değişimi yok','Lift Master','Boş palet','Parça yük',
     'Yük üstü','İskele malzemesi','Açık veya kapalı kasa','Tenteli veya açık kasa']) as labels(label)
   on lower(translate(btrim(line,E' \t\r.!'),'İIŞÜĞÖÇ','iışüğöç'))=lower(translate(label,'İIŞÜĞÖÇ','iışüğöç'))
   group by label
 )
 select coalesce(string_agg(label,E'\n' order by first_pos),'') from allowed
$function$;

create index listings_manual_owner_active on public.listings(owner_id,expires_at)
 where status='active' and not wa_imported;
create or replace function private.listing_quota() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' and new.wa_imported then return new; end if;
 if tg_op='UPDATE' and new.owner_suspended is distinct from old.owner_suspended
    and (to_jsonb(new)-'owner_suspended')=(to_jsonb(old)-'owner_suspended') then return new; end if;
 if new.status<>'active' or auth.uid() is null or auth.uid()<>new.owner_id then return new; end if;
 if tg_op='UPDATE' and old.status='active' and old.expires_at>now() then return new; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.owner_id::text,7312));
 if (select count(*) from public.listings l
     where not l.wa_imported and l.owner_id=new.owner_id and l.status='active' and l.expires_at>now() and l.id is distinct from new.id)>=10 then
  raise exception 'Listing limit' using errcode='54000';
 end if;
 return new;
end $$;
create or replace function private.wa_auto_publish(p_message text) returns integer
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
 if not found or s.sent_at <= statement_timestamp()-interval '6 hours'
    or s.sent_at > statement_timestamp()+interval '5 minutes' then return 0;end if;
 if s.group_ref is not null then
  perform 1 from private.wa_groups where id=s.group_ref and not paused for share;
  if not found then return 0;end if;
 end if;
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
    or (f->>'kind'='load' and length(f->>'timing')>32)
    or (f->>'kind'='truck' and (nullif(f->>'availableOn','') is null or f->>'amount' is null)) then continue;end if;
   -- Only catalog facts reach the listing, not raw messages, names, or free-text notes.
   k:=encode(sha256(convert_to(jsonb_build_array(f->>'kind',f#>>'{from,city}',f#>>'{destinations,0,city}',
    f->>'vehicle',f->>'body',f->>'amount',f->>'cargo',f->>'timing',f->>'availableOn',f->>'availableUntil',p.contact_phone)::text,'UTF8')),'hex');
   -- Preserve pre-upgrade keys for routes without districts.
   if coalesce(f#>>'{from,district}',f#>>'{destinations,0,district}') is not null then
    k:=encode(sha256(convert_to(jsonb_build_array(k,f#>>'{from,district}',f#>>'{destinations,0,district}')::text,'UTF8')),'hex');
   end if;
   perform pg_advisory_xact_lock(hashtextextended(k,6105));
   select x.listing_id into key_id from private.wa_publication_keys x join public.listings l on l.id=x.listing_id
    where x.fingerprint=k and l.status='active' and l.expires_at>statement_timestamp();
   if found then continue;end if;
   begin
    perform private.require_activity(p.granted_by);
    insert into public.listings(wa_imported,from_district,to_district,owner_id,kind,from_city,to_city,vehicle,body,amount,cargo,note,owner_label,
     loading_text,available_on,available_until,available_time,items,contact_phone,contact_consent,expires_at)
    values(true,f#>>'{from,district}',f#>>'{destinations,0,district}',p.granted_by,f->>'kind',f#>>'{from,city}',f#>>'{destinations,0,city}',coalesce(f->>'vehicle',''),coalesce(f->>'body',''),
     (f->>'amount')::numeric,case when f->>'kind'='load' then coalesce(f->>'cargo','') else '' end,
     case when p_message ~ '^group-[a-f0-9]{64}$' then private.wa_safe_note(f->>'publicNote') else '' end,'İlan sahibi',
     case when f->>'kind'='load' then coalesce(f->>'timing','') end,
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

create or replace function public.nakgo_wa_finish(p_id bigint, p_lease uuid, p_drafts jsonb)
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
 if jsonb_typeof(p_drafts) is distinct from 'array' or jsonb_array_length(p_drafts) not between 0 and 30 then raise exception 'Invalid drafts';end if;
 for d in select value from jsonb_array_elements(p_drafts) loop
  if jsonb_typeof(d->'fields') is distinct from 'object' or jsonb_typeof(d->'issues') is distinct from 'array' or length(d->>'fingerprint')<>64 then raise exception 'Invalid draft';end if;
  i:=i+1;insert into private.wa_drafts(source_id,ordinal,fields,issues,confidence,fingerprint) values(p_id,i,d->'fields',d->'issues',(d->>'confidence')::numeric,d->>'fingerprint');
 end loop;
 update private.wa_sources set state='done',lease=null,lease_until=null where id=p_id;
 perform private.wa_auto_publish(s.message_id);
end $function$;

create or replace function public.nakgo_wa_ingest(p_messages jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m jsonb; n integer:=0; changed integer; gid bigint;
begin
 if not exists(select 1 from private.wa_intake_settings where id and enabled) then
  raise exception 'WhatsApp intake disabled' using errcode='PT503';
 end if;
 if jsonb_typeof(p_messages) is distinct from 'array' or jsonb_array_length(p_messages)>100 then raise exception 'Invalid batch'; end if;
 for m in select value from jsonb_array_elements(p_messages) loop
  if m->>'messageId' is null or m->>'text' is null or m->>'timestamp' is null
    or (m->>'messageId' !~ '^group-[a-f0-9]{64}$' and coalesce(m->>'fromPhone','') !~ '^\+[1-9][0-9]{7,14}$') or (m->>'timestamp')::numeric<=0 then raise exception 'Invalid message'; end if;
  gid:=null;
  if m->>'messageId' ~ '^group-[a-f0-9]{64}$' then
   if coalesce(m->>'groupKey','') !~ '^[0-9a-f]{64}$' then raise exception 'Invalid group';end if;
   insert into private.wa_groups(source_key) values(m->>'groupKey') on conflict(source_key) do nothing;
   select id into strict gid from private.wa_groups where source_key=m->>'groupKey';
  end if;
  insert into private.wa_sources(message_id,sender,original_text,sent_at,group_ref) values(m->>'messageId',case when gid is null then m->>'fromPhone' end,m->>'text',to_timestamp((m->>'timestamp')::double precision),gid) on conflict(message_id) do nothing;
  get diagnostics changed=row_count;n:=n+changed;
 end loop;return n;
end $function$;

commit;
