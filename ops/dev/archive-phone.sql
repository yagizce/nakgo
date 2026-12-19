-- Only the archived DEV branch. Do not put this file in the main migration chain.
begin;
set local lock_timeout='3s';
set local statement_timeout='30s';
do $guard$
begin
 if (select md5(pg_get_constraintdef(oid)) from pg_constraint where conrelid='public.listings'::regclass and conname='listing_content_presence') is distinct from 'b22341453672eaf74ea98aabd6a15fb6'
 or (select md5(prosrc) from pg_proc where oid='public.nakgo_listing_contact(bigint)'::regprocedure) is distinct from '6beff3a4258baa691bad9b6a6e56f3b4'
 or (select md5(prosrc) from pg_proc where oid='public.nakgo_set_favorite(bigint,boolean)'::regprocedure) is distinct from 'ab07ee7d3a95cb62dfaf010ecaec0073'
 or to_regclass('public.route_alerts') is not null
 or has_column_privilege('authenticated','public.listings','contact_phone','select')
 or has_function_privilege('anon','public.nakgo_listing_contact(bigint)','execute')
 then raise exception 'Unexpected DEV schema'; end if;
end $guard$;

alter table public.listings
 add column from_district text check (char_length(from_district) between 1 and 40),
 add column to_district text check (char_length(to_district) between 1 and 40),
 drop constraint listing_content_presence,
 add constraint listing_content_presence check (
 (content_redacted_at is null and owner_id is not null and from_city is not null and to_city is not null
  and vehicle is not null and body is not null and (kind='load' or amount is not null))
 or (content_redacted_at is not null and owner_id is null and from_city is null and to_city is null
  and from_district is null and to_district is null and vehicle is null and body is null and amount is null)
 );
grant select(from_district,to_district), insert(from_district,to_district), update(from_district,to_district) on public.listings to authenticated;
create function private.clear_redacted_districts() returns trigger language plpgsql set search_path='' as $$
begin
 new.from_district:=null;
 new.to_district:=null;
 return new;
end $$;
revoke all on function private.clear_redacted_districts() from public,anon,authenticated;
create trigger clear_redacted_districts before update of content_redacted_at on public.listings
 for each row when (new.content_redacted_at is not null) execute function private.clear_redacted_districts();

-- Keep the original contact function and ACL. Both signatures enforce the same checks.
create function public.nakgo_listing_contact(p_id bigint,p_channel text) returns text
language sql security invoker set search_path='' as $$
 select public.nakgo_listing_contact(p_id);
$$;
revoke all on function public.nakgo_listing_contact(bigint,text) from public,anon;
grant execute on function public.nakgo_listing_contact(bigint,text) to authenticated;
create table public.route_alerts (
 id bigint generated always as identity primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 kind text not null default 'load' check(kind in ('load','truck')),
 from_city text check(from_city is null or char_length(from_city) between 1 and 60),
 to_city text check(to_city is null or char_length(to_city) between 1 and 60),
 vehicle text check(vehicle is null or char_length(vehicle) between 1 and 40),
 body text check(body is null or char_length(body) between 1 and 40),
 active boolean not null default true,
 -- Listings created after this moment count as new for the bell.
 seen_at timestamptz not null default now(),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint route_alerts_has_route check(from_city is not null or to_city is not null)
);
create unique index route_alerts_unique on public.route_alerts
 (user_id,kind,coalesce(from_city,''),coalesce(to_city,''),coalesce(vehicle,''),coalesce(body,''));
create index route_alerts_user on public.route_alerts(user_id,id desc);
alter table public.route_alerts enable row level security;
revoke all on public.route_alerts from public,anon,authenticated;
grant select on public.route_alerts to authenticated;
create policy route_alerts_read_own on public.route_alerts for select to authenticated
 using(user_id=(select auth.uid()));

create function private.route_alert_actor() returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
 if actor is null or not exists(select 1 from auth.users where id=actor and email_confirmed_at is not null) then
  raise exception 'Verified account required' using errcode='42501'; end if;
 perform private.require_activity(actor);
 return actor;
end $$;
revoke all on function private.route_alert_actor() from public,anon,authenticated;

create function public.nakgo_save_route_alert(p_kind text,p_from text,p_to text,p_vehicle text,p_body text)
returns public.route_alerts language plpgsql security definer set search_path='' as $$
declare actor uuid:=private.route_alert_actor(); r public.route_alerts;
 v_from text:=nullif(btrim(coalesce(p_from,'')),''); v_to text:=nullif(btrim(coalesce(p_to,'')),'');
 v_vehicle text:=nullif(btrim(coalesce(p_vehicle,'')),''); v_body text:=nullif(btrim(coalesce(p_body,'')),'');
begin
 if p_kind is null or p_kind not in ('load','truck') or (v_from is null and v_to is null) then
  raise exception 'Invalid route alert' using errcode='22023'; end if;
 -- One lock per account serializes the limit check with concurrent inserts.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,7311));
 if (select count(*) from public.route_alerts where user_id=actor)>=20 then
  raise exception 'Route alert limit' using errcode='54000'; end if;
 insert into public.route_alerts(user_id,kind,from_city,to_city,vehicle,body)
  values(actor,p_kind,v_from,v_to,v_vehicle,v_body)
  on conflict (user_id,kind,coalesce(from_city,''),coalesce(to_city,''),coalesce(vehicle,''),coalesce(body,'')) do nothing
  returning * into r;
 if r.id is null then raise exception 'Route alert exists' using errcode='23505'; end if;
 return r;
end $$;

create function public.nakgo_set_route_alert(p_id bigint,p_active boolean)
returns public.route_alerts language plpgsql security definer set search_path='' as $$
declare actor uuid:=private.route_alert_actor(); r public.route_alerts;
begin
 if p_id is null or p_active is null then raise exception 'Invalid route alert' using errcode='22023'; end if;
 -- Turning an alert back on starts from now, so old listings do not ring again.
 update public.route_alerts set active=p_active,updated_at=now(),
  seen_at=case when p_active and not active then now() else seen_at end
  where id=p_id and user_id=actor returning * into r;
 if r.id is null then raise exception 'Route alert unavailable' using errcode='42501'; end if;
 return r;
end $$;

create function public.nakgo_remove_route_alert(p_id bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
 -- Removal works even for a suspended account: it only deletes the user's own preference.
 if actor is null then raise exception 'Sign in required' using errcode='42501'; end if;
 if p_id is null then raise exception 'Invalid route alert' using errcode='22023'; end if;
 delete from public.route_alerts where id=p_id and user_id=actor;
 if not found then raise exception 'Route alert unavailable' using errcode='42501'; end if;
 return jsonb_build_object('id',p_id,'removed',true);
end $$;

-- Opening the bell marks every alert of the account as seen, on every device.
create function public.nakgo_route_alerts_seen()
returns integer language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); n integer;
begin
 if actor is null then raise exception 'Sign in required' using errcode='42501'; end if;
 update public.route_alerts set seen_at=now() where user_id=actor and active;
 get diagnostics n=row_count;
 return n;
end $$;

revoke all on function public.nakgo_save_route_alert(text,text,text,text,text) from public,anon;
revoke all on function public.nakgo_set_route_alert(bigint,boolean) from public,anon;
revoke all on function public.nakgo_remove_route_alert(bigint) from public,anon;
revoke all on function public.nakgo_route_alerts_seen() from public,anon;
grant execute on function public.nakgo_save_route_alert(text,text,text,text,text) to authenticated;
grant execute on function public.nakgo_set_route_alert(bigint,boolean) to authenticated;
grant execute on function public.nakgo_remove_route_alert(bigint) to authenticated;
grant execute on function public.nakgo_route_alerts_seen() to authenticated;
comment on table public.route_alerts is 'Private route alerts. Matching happens on listings the user can already read; no listing data is copied here.';
do $migration$
declare
  f regprocedure;
  source text;
  old_check constant text := 'where id=actor and email_confirmed_at is not null';
  new_check constant text := $check$where id=actor and is_anonymous is false and
    (email_confirmed_at is not null or (phone_confirmed_at is not null and phone ~ '^90[5][0-9]{9}$'))$check$;
begin
  foreach f in array array['public.nakgo_listing_contact(bigint)',
    'public.nakgo_set_favorite(bigint,boolean)','private.route_alert_actor()']::regprocedure[]
  loop
    source := pg_get_functiondef(f);
    if array_length(string_to_array(source,old_check),1) is distinct from 2 then
      raise exception 'Unexpected account check in %', f;
    end if;
    if f='public.nakgo_listing_contact(bigint)'::regprocedure then
      if position('or not l.contact_consent' in source)=0 then raise exception 'Unexpected consent check';end if;
      source:=replace(source,'or not l.contact_consent',$date$or (l.loading_text is null and coalesce(l.available_until,l.available_on)<(statement_timestamp() at time zone 'Europe/Istanbul')::date)
  or not l.contact_consent$date$);
    end if;
    execute replace(source,old_check,new_check);
  end loop;
end $migration$;
commit;
