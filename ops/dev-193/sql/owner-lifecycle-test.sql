begin;
do $$declare u uuid:=gen_random_uuid(); v uuid:=gen_random_uuid();begin
insert into auth.users(id,is_anonymous,email_confirmed_at) values(u,false,now()),(v,false,now());
perform set_config('request.jwt.claim.sub',u::text,true);
insert into public.profiles(id,display_name,account_type) values(u,'DEV SQL kabul sahibi','owner'),(v,'DEV SQL kabul okuyucu','owner');
perform set_config('test.owner',u::text,true);
perform set_config('test.reader',v::text,true);
perform set_config('test.admin',(select user_id::text from private.admin_members where active),true);
end$$;
set local role authenticated;
do $$declare i bigint;u uuid:=current_setting('test.owner')::uuid;begin
perform set_config('request.jwt.claim.sub',u::text,true);
insert into public.listings(kind,from_city,to_city,vehicle,body,cargo,loading_text,owner_label,contact_phone,contact_consent)
values('load','Ankara','Bursa','Tır','Tenteli','Sentetik kabul','Bugün','TEST_OWNER_PRIVATE','+905000000000',true) returning id into i;
perform set_config('test.listing',i::text,true);
if not exists(select 1 from public.listings where id=i and status='active' and expires_at-published_at=interval '6 hours' and amount is null) then raise exception 'create or expiry';end if;
update public.listings set to_city='İzmir',amount=12.5 where id=i;
if not exists(select 1 from public.listings where id=i and to_city='İzmir' and amount=12.5 and expires_at-published_at=interval '6 hours') then raise exception 'edit';end if;
end$$;
do $$declare i bigint:=current_setting('test.listing')::bigint; result jsonb; expiry timestamptz;begin
perform set_config('request.jwt.claim.sub',current_setting('test.reader'),true);
begin perform public.nakgo_listing_set_active(i,false);raise exception 'other account closed';exception when insufficient_privilege then null;end;
perform set_config('request.jwt.claim.sub',current_setting('test.owner'),true);
select expires_at into strict expiry from public.listings where id=i;
result:=public.nakgo_listing_set_active(i,false);
if result->>'status'<>'closed' or (result->>'expires_at')::timestamptz is distinct from expiry
 or result ?| array['contact_phone','contact_consent','owner_label'] then raise exception 'closure or projection';end if;
if not exists(select 1 from jsonb_array_elements(public.nakgo_my_listings(null)) j where (j->>'id')::bigint=i and j->>'status'='closed') then raise exception 'closed missing';end if;
if public.nakgo_listing_set_active(i,false) is distinct from result then raise exception 'retry';end if;
if exists(select 1 from public.nakgo_public_listings(null) l where l.id=i) then raise exception 'still public';end if;
perform set_config('request.jwt.claim.sub',current_setting('test.reader'),true);
begin perform public.nakgo_listing_contact(i,'call');raise exception 'closed contact allowed';exception when insufficient_privilege then null;end;
if exists(select 1 from jsonb_array_elements(public.nakgo_my_listings(null)) j where (j->>'id')::bigint=i) then raise exception 'closed exposed';end if;
begin perform public.nakgo_listing_set_active(i,true);raise exception 'other owner allowed';exception when insufficient_privilege then null;end;
perform set_config('request.jwt.claim.sub',current_setting('test.owner'),true);
result:=public.nakgo_listing_set_active(i,true);
if result->>'status'<>'active' or (result->>'expires_at')::timestamptz<>statement_timestamp()+interval '6 hours' then raise exception 'reopen window';end if;
if public.nakgo_listing_set_active(i,true) is distinct from result then raise exception 'reopen retry changed';end if;
end$$;
reset role;
select not has_function_privilege('anon','public.nakgo_listing_set_active(bigint,boolean)','execute') guest_denied,
not has_column_privilege('authenticated','public.listings','contact_phone','select') as phone_column_private;
rollback;
