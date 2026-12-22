-- DEV v0 only. Preserve the two existing RPC signatures and ACLs.
set local lock_timeout='4s';
do $guard$ begin
 if md5(pg_get_functiondef('public.nakgo_admin_page(text,integer,text)'::regprocedure))<>'69a3c5e7a948d17ddf70499ee2511c6c'
 or md5(pg_get_functiondef('public.nakgo_listing_contact(bigint)'::regprocedure))<>'bd74dde73130fad4f539469da84c5fd4'
 or md5(pg_get_functiondef('public.nakgo_listing_contact(bigint,text)'::regprocedure))<>'3393d9cf600bf978b479a8f8374e67e5'
 or md5(pg_get_functiondef('public.nakgo_public_listings(bigint)'::regprocedure))<>'57c85a6b4dc670747e66e3ad35eae856'
 or (select count(*) from private.admin_members where active)<>1
 then raise exception 'Unexpected DEV schema';end if;
end $guard$;
create table private.contact_views (
 user_id uuid not null references auth.users(id) on delete cascade,
 listing_id bigint not null,
 viewed_at timestamptz not null,
 primary key(user_id,listing_id)
);
create index contact_views_user_time on private.contact_views(user_id,viewed_at);
create index contact_views_time on private.contact_views(viewed_at);
comment on table private.contact_views is 'Hesap başına görülen ilan numaraları; yalnız sınır hesabı için, 24 saatlik pencere. IP ve telefon yok.';

create table private.security_events (
 id bigint generated always as identity primary key,
 at timestamptz not null default statement_timestamp(),
 user_id uuid not null,
 kind text not null check(kind in('contact_limit_hour','contact_limit_day')),
 hour timestamptz not null,
 unique(user_id,kind,hour)
);
create index security_events_at on private.security_events(at);
comment on table private.security_events is 'Güvenlik olayları (ör. telefon görüntüleme sınırı aşımı). Değiştirilemez; 1 yıl saklanır. Hesap silinse de süre dolana kadar kalır.';

alter table private.contact_views enable row level security;
alter table private.security_events enable row level security;
revoke all on private.contact_views,private.security_events from public,anon,authenticated;

create function private.security_events_immutable() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='UPDATE' then raise exception 'Security events are append-only' using errcode='42501'; end if;
 if tg_op='TRUNCATE' then raise exception 'Security events cannot be truncated' using errcode='42501'; end if;
 if old.at>statement_timestamp()-interval '1 year' then raise exception 'Security event is retained for 1 year' using errcode='42501'; end if;
 return old;
end $$;
create trigger security_events_immutable before update or delete on private.security_events
 for each row execute function private.security_events_immutable();
create trigger security_events_no_truncate before truncate on private.security_events
 for each statement execute function private.security_events_immutable();


revoke all on sequence private.security_events_id_seq from public,anon,authenticated;
revoke all on function private.security_events_immutable() from public,anon,authenticated;
CREATE OR REPLACE FUNCTION public.nakgo_listing_contact(p_id bigint)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare l public.listings; actor uuid:=auth.uid();t timestamptz:=statement_timestamp();in_hour int;in_day int;
begin
 if actor is null or not exists(select 1 from auth.users where id=actor and is_anonymous is false and
    (email_confirmed_at is not null or (phone_confirmed_at is not null and phone ~ '^90[5][0-9]{9}$')))
  or coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous','false')<>'false' then
  raise exception 'Verified account required' using errcode='42501';end if;
 perform private.require_activity(actor);select * into l from public.listings where id=p_id;
 if found and l.owner_id=actor then return l.contact_phone;end if;
 if not found or (l.status='active' and l.content_redacted_at is null
 and l.published_at<=statement_timestamp() and l.published_at>statement_timestamp()-interval '6 hours'
 and l.expires_at>statement_timestamp() and l.contact_consent and l.contact_phone is not null
 and (l.loading_text is not null or coalesce(l.available_until,l.available_on)>=(statement_timestamp() at time zone 'Europe/Istanbul')::date)
 and not private.account_suspended(l.owner_id)
 and not exists(select 1 from private.listing_moderation m where m.listing_id=l.id and m.removed)
 and not exists(select 1 from private.wa_drafts d where d.listing_id=l.id and
   (d.status<>'published' or not exists(select 1 from private.wa_sources s
    join private.wa_publication_permissions p on p.message_id=s.message_id
    where s.id=d.source_id and p.contact_phone=l.contact_phone and p.active and p.valid_until>statement_timestamp())))) is not true or l.status<>'active' or l.published_at is null or l.published_at>statement_timestamp()
  or coalesce(l.expires_at,l.created_at+interval '6 hours')<=statement_timestamp()
  or (l.loading_text is null and coalesce(l.available_until,l.available_on)<(statement_timestamp() at time zone 'Europe/Istanbul')::date)
  or not l.contact_consent or l.contact_phone is null
  or exists(select 1 from private.listing_moderation where listing_id=p_id and removed)
  or private.account_suspended(l.owner_id) then
  raise exception 'Listing unavailable' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,7311));
 if not exists(select 1 from private.contact_views where user_id=actor and listing_id=p_id and viewed_at>t-interval '24 hours') then
  select count(*) filter(where viewed_at>t-interval '60 minutes'),count(*) into in_hour,in_day
  from private.contact_views where user_id=actor and viewed_at>t-interval '24 hours';
  if in_hour>=30 or in_day>=100 then
   insert into private.security_events(user_id,kind,hour)
   values(actor,case when in_day>=100 then 'contact_limit_day' else 'contact_limit_hour' end,date_trunc('hour',t,'UTC'))
   on conflict(user_id,kind,hour) do nothing;
   return null;
  end if;
  insert into private.contact_views(user_id,listing_id,viewed_at) values(actor,p_id,t) on conflict(user_id,listing_id) do update set viewed_at=excluded.viewed_at;
 end if;
 return l.contact_phone;
end $function$
;
create table private.listing_reports (
 id bigint generated always as identity primary key,
 reporter_id uuid references auth.users(id) on delete set null,
 subject text not null check(subject in('listing','account')),
 listing_id bigint not null check(listing_id>0),
 account_id uuid references auth.users(id) on delete set null,
 reason text not null check(reason in('fake','fraud','inappropriate','wrong_info','other')),
 note text not null default '' check(char_length(note)<=200),
 status text not null default 'open' check(status in('open','reviewing','resolved','rejected')),
 revision bigint not null default 0 check(revision>=0),
 reviewed_by uuid references auth.users(id) on delete set null,
 reviewed_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create unique index listing_reports_open_listing on private.listing_reports(reporter_id,listing_id)
 where subject='listing' and status in('open','reviewing');
create unique index listing_reports_open_account on private.listing_reports(reporter_id,account_id)
 where subject='account' and status in('open','reviewing');
create index listing_reports_reporter_recent on private.listing_reports(reporter_id,created_at);
create index listing_reports_status on private.listing_reports(status,id);
comment on table private.listing_reports is 'Kullanıcı şikâyetleri. Yalnız yönetici okur; şikâyet edilen göremez. Otomatik silinmez.';
alter table private.listing_reports enable row level security;
revoke all on private.listing_reports from public,anon,authenticated;
revoke all on sequence private.listing_reports_id_seq from public,anon,authenticated;

create function private.report_json(r private.listing_reports) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',r.id,'subject',r.subject,'listing_id',r.listing_id,'reason',r.reason,'status',r.status,
  'created_at',r.created_at) $$;

-- Tek iş kuralı; v0 ve v1 bunu çağırır. Kimlik ve askı denetimi çağırandadır.
create function private.report_create(p_actor uuid,p_listing_id bigint,p_subject text,p_reason text,p_note text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare l public.listings; r private.listing_reports; n text:=btrim(regexp_replace(coalesce(p_note,''),'[[:cntrl:]]+',' ','g'));
begin
 if p_actor is null then raise exception 'Sign in required' using errcode='42501'; end if;
 if p_listing_id is null or p_listing_id<1 or p_listing_id>9007199254740991 or p_subject is null or p_subject not in('listing','account')
  or p_reason is null or p_reason not in('fake','fraud','inappropriate','wrong_info','other') or char_length(n)>200 then
  raise exception 'Invalid report' using errcode='22023'; end if;
 select * into l from public.listings where id=p_listing_id;
 if not found or (l.status='active' and l.content_redacted_at is null
 and l.published_at<=statement_timestamp() and l.published_at>statement_timestamp()-interval '6 hours'
 and l.expires_at>statement_timestamp() and l.contact_consent and l.contact_phone is not null
 and (l.loading_text is not null or coalesce(l.available_until,l.available_on)>=(statement_timestamp() at time zone 'Europe/Istanbul')::date)
 and not private.account_suspended(l.owner_id)
 and not exists(select 1 from private.listing_moderation m where m.listing_id=l.id and m.removed)
 and not exists(select 1 from private.wa_drafts d where d.listing_id=l.id and
   (d.status<>'published' or not exists(select 1 from private.wa_sources s
    join private.wa_publication_permissions p on p.message_id=s.message_id
    where s.id=d.source_id and p.contact_phone=l.contact_phone and p.active and p.valid_until>statement_timestamp())))) is not true then
  raise exception 'Listing unavailable' using errcode='42501'; end if;
 if l.owner_id is null or l.owner_id=p_actor then raise exception 'Own listing' using errcode='42501'; end if;
 -- Aynı kişinin eşzamanlı gönderimleri sırayla: tekrar ve sınır denetimi yarışmaz.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_actor::text,7301));
 select * into r from private.listing_reports x where x.reporter_id=p_actor and x.subject=p_subject and x.status in('open','reviewing')
  and ((p_subject='listing' and x.listing_id=p_listing_id) or (p_subject='account' and x.account_id=l.owner_id)) limit 1;
 if found then return jsonb_build_object('report',private.report_json(r),'created',false); end if;
 if (select count(*) from private.listing_reports x where x.reporter_id=p_actor and x.created_at>now()-interval '1 hour')>=10
  or (select count(*) from private.listing_reports x where x.reporter_id=p_actor and x.created_at>now()-interval '24 hours')>=30 then
  raise exception 'Report limit' using errcode='54000'; end if;
 insert into private.listing_reports(reporter_id,subject,listing_id,account_id,reason,note)
  values(p_actor,p_subject,p_listing_id,l.owner_id,p_reason,n) returning * into r;
 return jsonb_build_object('report',private.report_json(r),'created',true);
end $$;
revoke all on function private.report_json(private.listing_reports),private.report_create(uuid,bigint,text,text,text) from public,anon,authenticated;

-- v0: bugünkü istemci (api şeması canlıda açılana kadar).
create function public.nakgo_report_listing(p_listing_id bigint,p_subject text,p_reason text,p_note text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
 if actor is null or not exists(select 1 from auth.users where id=actor and email_confirmed_at is not null and is_anonymous is false) then
  raise exception 'Verified account required' using errcode='42501'; end if;
 perform private.require_activity(actor);
 return private.report_create(actor,p_listing_id,p_subject,p_reason,p_note);
end $$;
revoke all on function public.nakgo_report_listing(bigint,text,text,text) from public,anon;
grant execute on function public.nakgo_report_listing(bigint,text,text,text) to authenticated;

-- v1
create function public.nakgo_admin_reports(p_status text default '',p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare f text:=coalesce(p_status,''); result jsonb;
begin
 if not private.is_nakgo_admin() then raise exception 'Admin required' using errcode='42501'; end if;
 if f not in('','open','reviewing','resolved','rejected') or p_offset is null or p_offset<0 or p_offset>100000 then
  raise exception 'Invalid query' using errcode='22023'; end if;
 select coalesce(jsonb_agg(to_jsonb(t) order by t.id desc),'[]'::jsonb) into result from
 (select r.id,r.subject,r.listing_id,r.reason,r.note,r.status,r.revision,r.created_at,r.updated_at,r.reviewed_at,
   r.reporter_id,coalesce(rp.display_name,'Kullanıcı') reporter_label,r.account_id,coalesce(ap.display_name,l.owner_label,'Kullanıcı') account_label,
   l.kind,l.from_city,l.to_city,l.status listing_status,
   (select count(*) from private.listing_reports x where x.listing_id=r.listing_id and x.status in('open','reviewing')) open_on_listing
  from private.listing_reports r left join public.listings l on l.id=r.listing_id
   left join public.profiles rp on rp.id=r.reporter_id left join public.profiles ap on ap.id=r.account_id
  where f='' or r.status=f order by r.id desc limit 21 offset p_offset) t;
 return result;
end $$;
revoke all on function public.nakgo_admin_reports(text,integer) from public,anon;
grant execute on function public.nakgo_admin_reports(text,integer) to authenticated;

create function public.nakgo_admin_report_set(p_id bigint,p_status text,p_reason text,p_revision bigint)
returns jsonb language plpgsql security definer set search_path='' set lock_timeout='4s' as $$
declare actor uuid:=auth.uid(); r private.listing_reports; reason_value text:=btrim(coalesce(p_reason,''));
begin
 if not private.is_nakgo_admin() then raise exception 'Admin required' using errcode='42501'; end if;
 if p_id is null or p_id<1 or p_status is null or p_status not in('open','reviewing','resolved','rejected')
  or p_revision is null or p_revision<0 or char_length(reason_value) not between 3 and 500 then
  raise exception 'Invalid moderation' using errcode='22023'; end if;

 select * into r from private.listing_reports where id=p_id for update;
 if not found then raise exception 'Report unavailable' using errcode='22023'; end if;
 -- PT409 (HTTP 409): PostgREST 40001'i serileştirme hatası sayıp işlemi yeniden dener; değişmeyen revision'da sonsuz döngü olur.
 if r.revision<>p_revision then raise exception 'Moderation changed; refresh' using errcode='PT409'; end if;
 if r.status=p_status then return jsonb_build_object('revision',r.revision,'changed',false); end if;
 update private.listing_reports set status=p_status,revision=r.revision+1,reviewed_by=actor,reviewed_at=now(),updated_at=now() where id=p_id;
 insert into private.admin_audit(actor_id,target,action,reason,revision) values(actor,'report:'||p_id,'report_'||p_status,reason_value,r.revision+1);
 return jsonb_build_object('revision',r.revision+1,'changed',true);
end $$;
revoke all on function public.nakgo_admin_report_set(bigint,text,text,bigint) from public,anon;
grant execute on function public.nakgo_admin_report_set(bigint,text,text,bigint) to authenticated;
CREATE OR REPLACE FUNCTION public.nakgo_admin_page(p_section text, p_offset integer DEFAULT 0, p_search text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb; term text:=btrim(coalesce(p_search,''));
begin
 if not private.is_nakgo_admin() then raise exception 'Admin required' using errcode='42501'; end if;
 if p_offset is null or p_offset<0 or p_offset>100000 or char_length(term)>100 then raise exception 'Invalid query' using errcode='22023'; end if;
 if p_section='overview' then
 return jsonb_build_object('users',(select count(*) from public.profiles),
 'listings',(select count(*) from public.listings l where l.status='active' and l.content_redacted_at is null
 and l.published_at<=statement_timestamp() and l.published_at>statement_timestamp()-interval '6 hours'
 and l.expires_at>statement_timestamp() and l.contact_consent and l.contact_phone is not null
 and (l.loading_text is not null or coalesce(l.available_until,l.available_on)>=(statement_timestamp() at time zone 'Europe/Istanbul')::date)
 and not private.account_suspended(l.owner_id)
 and not exists(select 1 from private.listing_moderation m where m.listing_id=l.id and m.removed)
 and not exists(select 1 from private.wa_drafts d where d.listing_id=l.id and
   (d.status<>'published' or not exists(select 1 from private.wa_sources s
    join private.wa_publication_permissions p on p.message_id=s.message_id
    where s.id=d.source_id and p.contact_phone=l.contact_phone and p.active and p.valid_until>statement_timestamp())))),
 'accounts_suspended',(select count(*) from private.account_moderation where suspended),'listings_today',(select count(*) from public.listings where published_at>=date_trunc('day',now(),'Europe/Istanbul')),'listings_removed',(select count(*) from private.listing_moderation where removed),'documents',(select count(*) from public.carrier_applications where status='submitted'),
 'jobs',(select count(*) from public.transport_jobs where status='ok' and stage<>3));
 elsif p_section='users' then
 if not exists(select 1 from private.data_access_grants where user_id=auth.uid() and capability='privacy_cases') then raise exception 'Privacy access denied' using errcode='42501';end if;
 select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) into result from
 (select p.id,p.display_name,p.account_type,p.city,p.created_at,coalesce(m.suspended,false) suspended,coalesce(m.revision,0) revision,coalesce(m.reason,'') reason,exists(select 1 from private.admin_members a where a.user_id=p.id and a.active) protected
 from public.profiles p left join private.account_moderation m on m.user_id=p.id
 where term='' or position(lower(term) in lower(p.display_name))>0 order by p.created_at desc,p.id limit 21 offset p_offset) t;
 elsif p_section='listings' then
 select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) into result from
 (select l.id,case when exists(select 1 from private.wa_drafts d where d.listing_id=l.id) then 'whatsapp' else 'manual' end as source,l.vehicle,l.expires_at,l.owner_label,l.kind,l.from_city,l.to_city,l.status,l.created_at,coalesce(m.removed,false) removed,coalesce(m.revision,0) revision,coalesce(m.reason,'') reason
 from public.listings l left join private.listing_moderation m on m.listing_id=l.id
 where l.content_redacted_at is null and l.published_at<=statement_timestamp() and l.published_at>statement_timestamp()-interval '6 hours' and coalesce(l.expires_at,l.created_at+interval '6 hours')>statement_timestamp() and (term='' or position(lower(term) in lower(l.owner_label||' '||l.from_city||' '||l.to_city))>0) order by l.id desc limit 21 offset p_offset) t;
 elsif p_section='moderation' then
 select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) into result from
 (select a.id,a.actor_id,coalesce(p.display_name,'Yönetici') actor_label,a.target,a.action,a.reason,a.created_at
 from private.admin_audit a left join public.profiles p on p.id=a.actor_id order by a.id desc limit 21 offset p_offset) t;
 elsif p_section='audit' then
 select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) into result from
 (select id,application_id,actor_id,action,note,created_at from public.carrier_document_audit order by id desc limit 21 offset p_offset) t;
 elsif p_section='security' then
 if term not in ('','contact_limit_hour','contact_limit_day') then raise exception 'Invalid filter' using errcode='22023';end if;
 select coalesce(jsonb_agg(to_jsonb(t) order by t.id desc),'[]'::jsonb) into result
 from (select e.id,e.at,e.kind,e.user_id,p.display_name from private.security_events e left join public.profiles p on p.id=e.user_id
 where term='' or e.kind=term order by e.id desc limit 21 offset p_offset) t;
 elsif p_section='health' then
 return jsonb_build_object('server_time',statement_timestamp(),'db_size',pg_database_size(current_database()),
 'api',jsonb_build_object('v1_enabled',false),'jobs',null,
 'retention',(select jsonb_build_object('last_run',last_success_at,'stale',last_success_at is null or last_success_at<now()-interval '26 hours','counts',jsonb_build_object('listings_redacted',last_redacted)) from private.listing_retention_state limit 1),
 'held',(select count(*) from private.listing_retention_holds where expires_at is null or expires_at>now()),
 'security',jsonb_build_object('events_24h',(select count(*) from private.security_events where at>=now()-interval '24 hours'),'events_7d',(select count(*) from private.security_events where at>=now()-interval '7 days')),
 'reports',jsonb_build_object('open',(select count(*) from private.listing_reports where status='open'),'reviewing',(select count(*) from private.listing_reports where status='reviewing')));
 else raise exception 'Invalid section' using errcode='22023'; end if;
 return result;
end $function$
;

revoke all on private.security_events, private.listing_reports,private.contact_views from service_role;
revoke all on function private.report_create(uuid,bigint,text,text,text),private.report_json(private.listing_reports),private.security_events_immutable(),public.nakgo_report_listing(bigint,text,text,text),public.nakgo_admin_reports(text,integer),public.nakgo_admin_report_set(bigint,text,text,bigint) from service_role;
do $verify$
declare a uuid;u uuid; k text; h jsonb;
begin
 if (select count(*) from public.listings)<>7 or (select count(*) from public.profiles)<>3 or (select count(*) from private.admin_members where active)<>1 then raise exception 'DEV data changed';end if;
 if (select count(*) from pg_class where relnamespace='private'::regnamespace and relname in ('security_events','contact_views','listing_reports') and relrowsecurity and not has_table_privilege('authenticated',oid,'select,insert,update,delete') and not has_table_privilege('anon',oid,'select,insert,update,delete'))<>3 then raise exception 'RLS or grants';end if;
 select user_id into strict a from private.admin_members where active;
 select id into strict u from auth.users where id<>a and email_confirmed_at is not null and not is_anonymous and not private.account_suspended(id) order by id limit 1;
 perform set_config('request.jwt.claim.sub',u::text,true);
 foreach k in array array['overview','moderation','health','security','listings'] loop
 begin perform public.nakgo_admin_page(k);raise exception 'Expected denial';exception when insufficient_privilege then null;end;
 end loop;
 begin perform public.nakgo_admin_reports();raise exception 'Unexpected access';exception when insufficient_privilege then null;end;
 begin perform public.nakgo_admin_report_set(-1,'resolved','DEV',0);raise exception 'Unexpected access';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',a::text,true);
 foreach k in array array['overview','moderation','health','security','listings'] loop
 if public.nakgo_admin_page(k) is null then raise exception 'Admin section unavailable';end if;
 end loop;
 h:=public.nakgo_admin_page('health');
 if (h->>'db_size')::bigint <=0 or jsonb_array_length(public.nakgo_admin_reports())<>(select least(count(*),21) from private.listing_reports) then raise exception 'Read mismatch';end if;
 perform set_config('request.jwt.claim.sub','',true);
end $verify$;
