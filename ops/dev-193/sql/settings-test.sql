begin;
select set_config('test.prefs_version',version::text,true) from private.panel_preferences where id and not maintenance and announcement='' and fuel is null;
do $$declare u uuid:=gen_random_uuid();begin
insert into auth.users(id,is_anonymous,email_confirmed_at) values(u,false,now());
perform set_config('request.jwt.claim.sub',u::text,true);
perform set_config('test.actor',u::text,true);
insert into public.profiles(id,display_name,account_type) values(u,'DEV rollback 193','owner');
insert into public.listings(id,owner_id,kind,from_city,to_city,vehicle,body,cargo,loading_text,owner_label,contact_phone,contact_consent,status) overriding system value values(9007199254740923,u,'load','Ankara','Bursa','Tır','Tenteli','DEV rollback','Bugün','DEV','+905000000000',true,'active');
perform set_config('test.admin',(select user_id::text from private.admin_members where active),true);
end $$;

set local role authenticated;
do $$declare u uuid:=current_setting('test.actor')::uuid; a text:=current_setting('test.admin');r jsonb;begin
begin perform public.nakgo_admin_tools('save','{"version":0,"maintenance":true,"fuel":50,"announcement":"test","reason":"DEV"}'::jsonb || jsonb_build_object('version',current_setting('test.prefs_version')::bigint));raise exception 'user allowed';exception when insufficient_privilege then null;end;
perform set_config('request.jwt.claim.sub',a,true);
perform public.nakgo_admin_tools('save','{"version":0,"maintenance":true,"fuel":50.25,"announcement":"DEV test","reason":"DEV"}'::jsonb || jsonb_build_object('version',current_setting('test.prefs_version')::bigint));
begin perform public.nakgo_admin_tools('save','{"version":0,"maintenance":false,"fuel":99,"announcement":"","reason":"DEV"}'::jsonb || jsonb_build_object('version',current_setting('test.prefs_version')::bigint));raise exception 'stale';exception when serialization_failure then null;end;
perform set_config('request.jwt.claim.sub',u::text,true);
if public.nakgo_app_settings() is distinct from '{"maintenance":true,"fuel":50.25,"announcement":"DEV test"}'::jsonb then raise exception 'member';end if;
end$$;
set local role anon;
do $$begin
 if public.nakgo_app_settings() is distinct from '{"maintenance":true,"fuel":50.25,"announcement":"DEV test"}'::jsonb then raise exception 'guest';end if;
end$$;
reset role;
do $$begin if has_table_privilege('anon','private.panel_preferences','select,update') or has_table_privilege('authenticated','private.panel_preferences','select,update') then raise exception 'table';end if;end$$;
do $$declare u uuid:=current_setting('test.actor')::uuid;begin
begin insert into public.listings(id,owner_id,kind,from_city,to_city,vehicle,body,cargo,loading_text,owner_label,contact_phone,contact_consent,status) overriding system value values(9007199254740924,u,'load','Ankara','Bursa','Tır','Tenteli','DEV rollback','Bugün','DEV','+905000000000',true,'active'); raise exception 'allowed';exception when sqlstate 'PT503' then null;end;
update public.listings set status='closed' where id=9007199254740923 and owner_id=u;
begin update public.listings set status='active' where id=9007199254740923 and owner_id=u;raise exception 'reactivation allowed';exception when sqlstate 'PT503' then null;end;
perform set_config('request.jwt.claim.sub',current_setting('test.admin'),true);
perform public.nakgo_admin_tools('save','{"maintenance":false,"fuel":"","announcement":"","reason":"DEV"}'::jsonb || jsonb_build_object('version',current_setting('test.prefs_version')::bigint+1));
perform set_config('request.jwt.claim.sub',u::text,true);
insert into public.listings(id,owner_id,kind,from_city,to_city,vehicle,body,cargo,loading_text,owner_label,contact_phone,contact_consent,status) overriding system value values(9007199254740924,u,'load','Ankara','Bursa','Tır','Tenteli','DEV rollback','Bugün','DEV','+905000000000',true,'active');
end$$;
select count(*) as synthetic,public.nakgo_app_settings() as restored from public.listings where owner_id=current_setting('test.actor')::uuid;
rollback;
