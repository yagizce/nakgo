-- Shared administration and application settings. External intake/requests remain optional.
begin;
create table if not exists private.panel_activity_limits(
 account uuid primary key references auth.users(id) on delete cascade,
 until_at timestamptz not null, version bigint not null);
create table if not exists private.panel_preferences(id boolean primary key check(id), announcement text not null default '',
 maintenance boolean not null default false, fuel numeric(8,2), version bigint not null default 0);
insert into private.panel_preferences(id) values(true) on conflict do nothing;
create table if not exists private.panel_log(id bigint generated always as identity primary key, actor uuid not null,
 operation text not null,target text not null, reason text not null,at timestamptz not null default now());
alter table private.panel_log enable row level security;
alter table private.panel_activity_limits enable row level security;
alter table private.panel_preferences enable row level security;
revoke all on private.panel_log,private.panel_activity_limits,private.panel_preferences from public,anon,authenticated;


create or replace function private.account_suspended(p_user uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from private.account_moderation where user_id=p_user and suspended)
 or exists(select 1 from private.panel_activity_limits where account=p_user and until_at>statement_timestamp())
$$;
create or replace function public.nakgo_admin_tools(p_op text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid; v bigint; editing public.listings; n numeric; permitted boolean; wa jsonb; t timestamptz:=statement_timestamp();
 why text:=btrim(p_data->>'reason'); dest text:='panel'; days text; result jsonb;
begin
 if not private.is_nakgo_admin() or (select count(*) from private.admin_members where active)<>1 then raise exception 'Admin only' using errcode='42501';end if;
 if p_op is null or jsonb_typeof(p_data) is distinct from 'object' or length(p_data::text)>3000 then raise exception 'Bad request' using errcode='22023';end if;
 if p_op in ('privacy','resolve') and (to_regclass('private.data_access_grants') is null or to_regprocedure('public.nakgo_privacy_queue()') is null or to_regclass('private.privacy_requests') is null) then
  if p_op='privacy' then return '{"available":false}'::jsonb;end if;
  raise exception 'Privacy queue unavailable' using errcode='42501';
 end if;
 if p_op in ('users','history','limit','privacy','resolve') and to_regclass('private.data_access_grants') is not null then
  execute 'select exists(select 1 from private.data_access_grants where user_id=$1 and capability=$2)' into permitted using auth.uid(),'privacy_cases';
  if not permitted then raise exception 'Restricted' using errcode='42501';end if;
 end if;
 if p_op='users' then
 if (p_data->>'offset') is null or (p_data->>'offset')::int not between 0 and 100000 or length(p_data->>'search')>60 then raise exception 'Invalid page';end if;
 return (select coalesce(jsonb_agg(e||jsonb_build_object('limited',private.account_suspended((e->>'id')::uuid) and not (e->>'suspended')::boolean) order by ord),'[]'::jsonb)
 from jsonb_array_elements(public.nakgo_admin_page('users',(p_data->>'offset')::int,p_data->>'search')) with ordinality x(e,ord));
 end if;
 if p_op='overview' then
 return public.nakgo_admin_page('overview')||jsonb_build_object('accounts_suspended',(select count(*) from public.profiles where private.account_suspended(id)));
 end if;
 if p_op='privacy' then return public.nakgo_privacy_queue();end if;
 if p_op='resolve' then
 if (p_data->>'status') not in ('reviewing','rejected','completed') or exists(select 1 from private.privacy_requests where id=(p_data->>'id')::bigint and kind='deletion' and p_data->>'status'='completed') then raise exception 'Deletion disabled' using errcode='42501';end if;
 return public.nakgo_privacy_resolve((p_data->>'id')::bigint,(p_data->>'revision')::int,p_data->>'status',why);
 end if;
 if p_op='sources' then
  if jsonb_typeof(p_data->'ids') is distinct from 'array' or jsonb_array_length(p_data->'ids')>50 then raise exception 'Invalid IDs';end if;
  if to_regclass('private.wa_drafts') is null then return '[]'::jsonb;end if;
  execute 'select coalesce(jsonb_agg(distinct listing_id),''[]'') from private.wa_drafts where listing_id in (select value::bigint from jsonb_array_elements_text($1))'
   into wa using p_data->'ids';
  return wa;
 end if;
 if p_op='metrics' then
  wa:='{"whatsapp_available":false}'::jsonb;
  if to_regclass('private.wa_sources') is not null and to_regclass('private.wa_drafts') is not null then
   execute $counts$select jsonb_build_object('whatsapp_available',true,
    'sources',(select count(*) from private.wa_sources where received_at >= $1),
    'published',(select count(*) from private.wa_drafts where created_at >= $1 and status='published'),
    'rejected',(select count(*) from private.wa_drafts where created_at >= $1 and status='rejected'),
    'duplicates',(select coalesce(sum(s.n-1),0) from (select count(*) n from private.wa_drafts where created_at >= $1 and nullif(fingerprint,'') is not null group by fingerprint having count(*)>1) s))$counts$
    into wa using t-interval '30 days';
  end if;
 return wa||jsonb_build_object('bytes',pg_database_size(current_database()),
 'routes',(select coalesce(jsonb_agg(r),'[]') from (select from_city,to_city,count(*) total,count(*) filter(where kind='load') loads from public.listings l where coalesce((to_jsonb(l)->>'published_at')::timestamptz,l.created_at) between t-interval '30 days' and t and (to_jsonb(l)->>'content_redacted_at') is null and (to_jsonb(l)->>'redacted_at') is null group by 1,2 order by 3 desc,1,2 limit 10) r),
 'flags',(select coalesce(jsonb_agg(r),'[]') from (select (array_agg(id::text order by id desc))[1:10] ids,from_city,to_city,vehicle from public.listings l
 where l.created_at<=t and status='active' and expires_at>t and contact_phone is not null and contact_consent and (to_jsonb(l)->>'content_redacted_at') is null and (to_jsonb(l)->>'redacted_at') is null
 group by contact_phone,kind,from_city,to_city,vehicle having count(*)>1 order by count(*) desc limit 20) r),
 'log',(select coalesce(jsonb_agg(r),'[]') from (select operation,target,at from private.panel_log order by id desc limit 20) r));
 end if;
 if p_op='settings' then return (select to_jsonb(s)-'id' from private.panel_preferences s);end if;
 if p_op in ('history','limit') then
 u:=(p_data->>'id')::uuid;dest:=u::text;
 if not exists(select 1 from public.profiles where id=u) then raise exception 'Unknown account';end if;
 if p_op='history' then
 return jsonb_build_object('version',coalesce((select version from private.panel_activity_limits where account=u),0),
 'until_at',(select until_at from private.panel_activity_limits where account=u and until_at>t),
 'suspended',exists(select 1 from private.account_moderation where user_id=u and suspended),
 'listings',(select coalesce(jsonb_agg(r),'[]') from (select id::text,status,from_city,to_city,expires_at from public.listings l where owner_id=u and (to_jsonb(l)->>'content_redacted_at') is null and (to_jsonb(l)->>'redacted_at') is null and (l.expires_at>t) order by l.created_at desc limit 20)r),
 'reports',(select coalesce(jsonb_agg(r),'[]') from (select id::text,status,reason from private.listing_reports where account_id=u or listing_id in (select id from public.listings where owner_id=u) order by created_at desc limit 20)r),
 'actions',(select coalesce(jsonb_agg(r),'[]') from (select action,created_at from private.admin_audit where target=dest union all select operation,at from private.panel_log where target=dest order by 2 desc limit 20)r));
 end if;
 end if;
 if p_op in ('listing','edit') then
 select * into strict editing from public.listings l where id=(p_data->>'id')::bigint and status='active' and expires_at>t and (to_jsonb(l)->>'content_redacted_at') is null and (to_jsonb(l)->>'redacted_at') is null and contact_consent and contact_phone is not null for update;
 if exists(select 1 from private.listing_moderation where listing_id=editing.id and removed) then raise exception 'Listing unavailable' using errcode='42501';end if;
 if to_regclass('private.wa_drafts') is not null then
  execute 'select exists(select 1 from private.wa_drafts where listing_id=$1)' into permitted using editing.id;
  if permitted then raise exception 'Source permission review required' using errcode='42501';end if;
 end if;
 dest:=editing.id::text;
 if p_op='listing' then return jsonb_build_object('from_city',editing.from_city,'to_city',editing.to_city,'vehicle',editing.vehicle,'amount',editing.amount,'version',editing.updated_at,'kind',editing.kind);end if;
 end if;
 if coalesce(length(why),0) not between 3 and 300 then raise exception 'Reason required' using errcode='22023';end if;
 if p_op='limit' then
 days:=p_data->>'days';
 if u=auth.uid() or exists(select 1 from private.admin_members where user_id=u and active) or days is null or days not in ('0','1','7','30','permanent') then raise exception 'Protected' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(dest,7290));
 select version into v from private.panel_activity_limits where account=u for update;
 if coalesce(v,0) is distinct from (p_data->>'version')::bigint or exists(select 1 from private.account_moderation where user_id=u and suspended) then raise exception 'Refresh' using errcode='PT409';end if;
 insert into private.panel_activity_limits values(u,case when days='permanent' then 'infinity'::timestamptz else t+make_interval(hours=>24*days::int) end,coalesce(v,0)+1)
 on conflict(account) do update set until_at=excluded.until_at,version=excluded.version;
 p_op:='limit_'||days;
 elsif p_op='edit' then
 if not (p_data ?& array['from_city','to_city','vehicle','amount']) or editing.updated_at is null or editing.updated_at is distinct from (p_data->>'version')::timestamptz then raise exception 'Refresh' using errcode='PT409';end if;
 n:=nullif(p_data->>'amount','')::numeric;
 if n is null and editing.kind='truck' or n<=0 or n>999 or n<>round(n,2) then raise exception 'Invalid amount';end if;
 update public.listings set from_city=p_data->>'from_city',to_city=p_data->>'to_city',vehicle=p_data->>'vehicle',amount=n,
 from_district=case when from_city=p_data->>'from_city' then from_district end,
 to_district=case when to_city=p_data->>'to_city' then to_district end where id=editing.id;
 elsif p_op='save' then
 n:=nullif(p_data->>'fuel','')::numeric;
 if n<=0 or n>9999 or n<>round(n,2) or coalesce(length(p_data->>'announcement'),501)>500 or jsonb_typeof(p_data->'maintenance') is distinct from 'boolean' then raise exception 'Invalid settings';end if;
 update private.panel_preferences set announcement=btrim(p_data->>'announcement'),maintenance=(p_data->>'maintenance')::boolean,fuel=n,version=version+1 where version=(p_data->>'version')::bigint;
 if not found then raise exception 'Refresh' using errcode='PT409';end if;
 else raise exception 'Unknown action' using errcode='22023';end if;
 insert into private.panel_log(actor,operation,target,reason) values(auth.uid(),p_op,dest,why);
 return jsonb_build_object('ok',true);
end$$;
revoke all on function public.nakgo_admin_tools(text,jsonb) from public,anon,authenticated;
grant execute on function public.nakgo_admin_tools(text,jsonb) to authenticated;


create or replace function public.nakgo_app_settings() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('announcement',announcement,'maintenance',maintenance,'fuel',fuel)
 from private.panel_preferences where id;
$$;
revoke all on function public.nakgo_app_settings() from public,anon,authenticated;
grant execute on function public.nakgo_app_settings() to anon,authenticated;
create or replace function private.guard_listing_maintenance() returns trigger language plpgsql security definer set search_path='' as $$
declare paused boolean;
begin
 if new.status='active' and (tg_op='INSERT' or old.status is distinct from 'active'
    or coalesce(old.expires_at<=statement_timestamp(),false) and new.expires_at>statement_timestamp()) then
  select maintenance into strict paused from private.panel_preferences where id for share;
  if paused is not false then raise exception 'Listing maintenance' using errcode='PT503';end if;
 end if;
 return new;
end$$;
revoke all on function private.guard_listing_maintenance() from public,anon,authenticated;
drop trigger if exists z_panel_maintenance on public.listings;
create trigger z_panel_maintenance before insert or update on public.listings for each row execute function private.guard_listing_maintenance();


do $$begin
 if exists(select 1 from pg_roles where rolname='service_role') then
  revoke all on private.panel_log,private.panel_activity_limits,private.panel_preferences from service_role;
  revoke all on function public.nakgo_admin_tools(text,jsonb),public.nakgo_app_settings(),private.guard_listing_maintenance() from service_role;
 end if;
end$$;
commit;
