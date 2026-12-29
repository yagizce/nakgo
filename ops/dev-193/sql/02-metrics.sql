-- Only nakgo-dev. Read-only admin aggregates. No contact telemetry in v0.
do $$begin
 if md5(pg_get_functiondef('public.nakgo_public_listings(bigint)'::regprocedure))<>'57c85a6b4dc670747e66e3ad35eae856' or (select count(*) from private.admin_members where active)<>1 then raise exception 'Unexpected DEV schema';end if;
end$$;
create function public.nakgo_admin_live(p_kind text default '') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare k text:=coalesce(p_kind,''); t timestamptz:=statement_timestamp(); tz constant text:='Europe/Istanbul'; day0 timestamptz;
begin
 if not private.is_nakgo_admin() then raise exception 'Admin required' using errcode='42501'; end if;
 if k not in('','load','truck') then raise exception 'Invalid query' using errcode='22023'; end if;
 day0:=date_trunc('day',t at time zone tz) at time zone tz;
 return (with l as (
   select x.id,x.kind,x.from_city,x.to_city,x.vehicle,x.published_at created_at,case when exists(select 1 from private.wa_drafts d where d.listing_id=x.id) then 'whatsapp' else 'manual' end source,coalesce(m.removed,false) removed
   from public.listings x left join private.listing_moderation m on m.listing_id=x.id
   where x.content_redacted_at is null and x.published_at<=t and x.published_at>=day0-interval '1 day' and (k='' or x.kind=k))
  select jsonb_build_object(
   'at',t,
   'active',(select count(*) from public.listings l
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
 and (k='' or l.kind=k)),
   'today',(select count(*) from l where created_at>=day0),
   'yesterday',(select count(*) from l where created_at<day0 and created_at<=t-interval '1 day'),
   'last_hour',(select count(*) from l where created_at>t-interval '1 hour'),
   'users_today',(select count(*) from public.profiles where created_at>=day0),
   'hours',(select jsonb_agg(jsonb_build_object('h',g,
      'loads',(select count(*) from l where created_at>=day0 and kind='load' and extract(hour from created_at at time zone tz)=g),
      'trucks',(select count(*) from l where created_at>=day0 and kind='truck' and extract(hour from created_at at time zone tz)=g)) order by g) from generate_series(0,23) g),
   'minutes',(select jsonb_agg(coalesce(n,0) order by g desc) from generate_series(0,59) g left join
      (select floor(extract(epoch from date_trunc('minute',t)+interval '1 minute'-created_at)/60)::int i,count(*) n from l
       where created_at>date_trunc('minute',t)-interval '59 minutes' group by 1) m on m.i=g),
   'recent',(select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc,r.id desc),'[]'::jsonb) from
      (select id,kind,from_city,to_city,vehicle,created_at,source from l where not removed and created_at>t-interval '24 hours' order by created_at desc,id desc limit 12) r),
   'from_cities',(select coalesce(jsonb_object_agg(from_city,n),'{}'::jsonb) from (select from_city,count(*) n from l where created_at>=day0 and not removed group by 1) x),
   'to_cities',(select coalesce(jsonb_object_agg(to_city,n),'{}'::jsonb) from (select to_city,count(*) n from l where created_at>=day0 and not removed group by 1) x)));
end $$;
revoke all on function public.nakgo_admin_live(text) from public,anon,service_role;
grant execute on function public.nakgo_admin_live(text) to authenticated;
create function public.nakgo_admin_statistics(p_from date,p_to date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare tz constant text:='Europe/Istanbul'; t timestamptz:=statement_timestamp();
begin
 if not private.is_nakgo_admin() then raise exception 'Admin required' using errcode='42501'; end if;
 if p_from is null or p_to is null or p_to>(t at time zone tz)::date or p_from>p_to or p_to-p_from>365 then raise exception 'Invalid period' using errcode='22023';end if;
 return (with l as (select (published_at at time zone tz)::date d,kind,from_city,vehicle,published_at,expires_at
 from public.listings where published_at>=p_from::timestamp at time zone tz and published_at<(p_to+1)::timestamp at time zone tz and published_at<=t and content_redacted_at is null),
 daily as (select d,count(*) listings,count(*) filter(where kind='load') loads,count(*) filter(where kind='truck') trucks from l group by d),
 u as (select (created_at at time zone tz)::date d,count(*) users from public.profiles where created_at>=p_from::timestamp at time zone tz and created_at<(p_to+1)::timestamp at time zone tz group by 1)
 select jsonb_build_object('days',(select jsonb_agg(jsonb_build_object('day',g.d,'listings',coalesce(listings,0),'loads',coalesce(loads,0),'trucks',coalesce(trucks,0),'users',coalesce(users,0)) order by g.d desc) from (select p_from+i d from generate_series(0,p_to-p_from)i)g left join daily using(d) left join u using(d)),
 'cities',(select jsonb_agg(c) from (select from_city name,count(*) count from l group by 1 order by 2 desc,1 limit 5)c),
 'vehicles',(select jsonb_agg(v) from (select vehicle name,count(*) count from l group by 1 order by 2 desc,1 limit 5)v),
 'ended',(select count(*) from l where expires_at<=t),'avg_hours',(select round(avg(extract(epoch from expires_at-published_at)/3600),2) from l where expires_at<=t)));
end $$;
revoke all on function public.nakgo_admin_statistics(date,date) from public,anon,service_role;
grant execute on function public.nakgo_admin_statistics(date,date) to authenticated;
do $$declare a uuid;u uuid;j jsonb; d date:=(now() at time zone 'Europe/Istanbul')::date;
begin
select user_id into strict a from private.admin_members where active;
select id into strict u from auth.users where id<>a and email_confirmed_at is not null limit 1;
if has_function_privilege('anon','public.nakgo_admin_statistics(date,date)','execute') or has_function_privilege('anon','public.nakgo_admin_live(text)','execute') then raise exception 'anonymous access';end if;
perform set_config('request.jwt.claim.sub',u::text,true);
begin perform public.nakgo_admin_live();raise exception 'normal';exception when insufficient_privilege then null;end;
begin perform public.nakgo_admin_statistics(d,d);raise exception 'normal';exception when insufficient_privilege then null;end;
perform set_config('request.jwt.claim.sub',a::text,true);
j:=public.nakgo_admin_live();
if jsonb_array_length(j->'hours')<>24 or jsonb_array_length(j->'minutes')<>60 or j->'active' is distinct from public.nakgo_admin_page('overview')->'listings' then raise exception 'counts';end if;
perform public.nakgo_admin_live('truck');perform public.nakgo_admin_live('load');
if jsonb_array_length(public.nakgo_admin_statistics(d-89,d)->'days')<>90 then raise exception 'range';end if;
begin perform public.nakgo_admin_statistics(d-366,d);raise exception 'long';exception when invalid_parameter_value then null;end;
end $$;
