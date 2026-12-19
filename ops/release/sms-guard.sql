-- Offline release candidate only. Install atomically on a clean SMS guard schema.
-- A permanent singleton keeps the launch date independent of rolling slot reuse.
create table private.sms_launch (
 singleton boolean primary key check(singleton),
 started_at timestamptz not null
);
alter table private.sms_launch enable row level security;
revoke all on private.sms_launch from public,anon,authenticated,service_role;
create table private.sms_slots (
 slot smallint primary key check(slot between 0 and 499),
 event_hash text not null unique check(event_hash ~ '^[a-f0-9]{64}$'),
 phone_hash text not null check(phone_hash ~ '^[a-f0-9]{64}$'),
 reserved_at timestamptz not null,
 delivered_to_api boolean not null default false
);
alter table private.sms_slots enable row level security;
revoke all on private.sms_slots from public,anon,authenticated,service_role;
create function public.nakgo_sms_reserve(p_event text,p_phone text) returns text
language plpgsql security definer set search_path='' as $$
declare t timestamptz; launch timestamptz; daily_limit integer; slot_id smallint; prior private.sms_slots;
begin
 perform pg_catalog.pg_advisory_xact_lock(723561098047);
 t:=clock_timestamp();
 select * into prior from private.sms_slots where event_hash=p_event;
 if found then
  if prior.phone_hash=p_phone and prior.delivered_to_api then return 'duplicate'; end if;
  return 'blocked';
 end if;
 insert into private.sms_launch(singleton,started_at) values(true,t)
 on conflict(singleton) do nothing;
 select started_at into strict launch from private.sms_launch where singleton;
 daily_limit:=case when (t at time zone 'Europe/Istanbul') <
    (launch at time zone 'Europe/Istanbul') + interval '1 month' then 500 else 200 end;
 if (select count(*) from private.sms_slots where reserved_at>t-interval '24 hours')>=daily_limit
 or exists(select 1 from private.sms_slots where phone_hash=p_phone and reserved_at>t-interval '60 seconds')
 or (select count(*) from private.sms_slots where phone_hash=p_phone and reserved_at>t-interval '1 hour')>=3
 or (select count(*) from private.sms_slots where phone_hash=p_phone and reserved_at>t-interval '24 hours')>=5
 then return 'blocked'; end if;
 select n into slot_id from generate_series(0,499) n left join private.sms_slots s on s.slot=n
 where s.slot is null or s.reserved_at<=t-interval '24 hours'
 order by s.reserved_at nulls first,n limit 1;
 if slot_id is null then return 'blocked'; end if;
 insert into private.sms_slots(slot,event_hash,phone_hash,reserved_at)
 values(slot_id,p_event,p_phone,t)
 on conflict(slot) do update set event_hash=excluded.event_hash,phone_hash=excluded.phone_hash,
 reserved_at=excluded.reserved_at,delivered_to_api=false;
 return 'reserved';
end $$;
create function public.nakgo_sms_accept(p_event text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 update private.sms_slots set delivered_to_api=true where event_hash=p_event;
 return found;
end $$;
revoke all on function public.nakgo_sms_reserve(text,text), public.nakgo_sms_accept(text) from public,anon,authenticated;
grant execute on function public.nakgo_sms_reserve(text,text), public.nakgo_sms_accept(text) to service_role;
