-- Only synthetic accounts in a rollback transaction. No external services.
begin;
do $$
declare
 a uuid:=(select user_id from private.admin_members where active);
 u uuid:=gen_random_uuid(); other_user uuid:=gen_random_uuid();
 item bigint; req bigint;
begin
 insert into auth.users(id,email_confirmed_at) values(u,now()),(other_user,now());
 perform set_config('request.jwt.claim.sub',u::text,true);
 insert into public.profiles(id,display_name,account_type) values(u,'Synthetic owner','owner');
 perform set_config('request.jwt.claim.sub',other_user::text,true);
 insert into public.profiles(id,display_name,account_type) values(other_user,'Synthetic reader','carrier');
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',u::text,true);
 insert into public.listings(kind,from_city,to_city,vehicle,body,cargo,loading_text,owner_label,contact_phone,contact_consent)
 values('load','Ankara','Bursa','Tır','Tenteli','Synthetic','Bugün','Synthetic','+905000000000',true) returning id into item;
 req:=(public.nakgo_privacy_request('deletion')->>'id')::bigint;
 if jsonb_array_length(public.nakgo_privacy_requests())<>1 then raise exception 'Missing own request'; end if;
 perform set_config('request.jwt.claim.sub',other_user::text,true);
 if public.nakgo_privacy_requests()<>'[]'::jsonb or public.nakgo_my_listings()<>'[]'::jsonb then raise exception 'Cross-account rows'; end if;
 begin perform public.nakgo_listing_set_active(item,false);raise exception 'Foreign close';exception when insufficient_privilege then null;end;
 begin perform public.nakgo_privacy_queue();raise exception 'Member queue';exception when insufficient_privilege then null;end;
 begin perform public.nakgo_admin_tools('save','{"reason":"Test","version":0,"maintenance":true,"announcement":""}');raise exception 'Member settings';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',u::text,true);
 if public.nakgo_listing_set_active(item,false)->>'status' is distinct from 'closed' then raise exception 'Owner close'; end if;
 perform set_config('request.jwt.claim.sub',other_user::text,true);
 begin perform public.nakgo_listing_set_active(item,true);raise exception 'Foreign reopen';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',u::text,true);
 if public.nakgo_listing_set_active(item,true)->>'status' is distinct from 'active' then raise exception 'Owner reopen'; end if;
 reset role;
 insert into private.data_access_grants(user_id,capability) values(a,'privacy_cases') on conflict do nothing;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform public.nakgo_privacy_queue();
 begin perform public.nakgo_privacy_resolve(req,0,'completed','Synthetic decision');raise exception 'Deletion completion';exception when insufficient_privilege then null;end;
 reset role;
 delete from private.data_access_grants where user_id=a and capability='privacy_cases';
 set local role authenticated;
 begin perform public.nakgo_privacy_queue();raise exception 'Revoked queue';exception when insufficient_privilege then null;end;
 begin perform public.nakgo_admin_page('users');raise exception 'Revoked list';exception when insufficient_privilege then null;end;
 begin perform public.nakgo_admin_tools('history',jsonb_build_object('id',u));raise exception 'Revoked history';exception when insufficient_privilege then null;end;
 reset role;
end$$;
rollback;
