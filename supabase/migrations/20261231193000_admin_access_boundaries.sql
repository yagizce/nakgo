-- Apply only to the reviewed RPC definitions. Keep signatures, grants, locks and audit history.
begin;
set local lock_timeout='5s';
do $migration$
declare
 d text;
 marker text;
begin
 if (select count(*) from private.admin_members where active)>1 then
  raise exception 'Review existing administrators before rollout';
 end if;
 d:=pg_get_functiondef('public.nakgo_admin_moderate(text,text,text,text,bigint)'::regprocedure);
 marker:='if p_revision is null or p_revision<0';
 if array_length(string_to_array(d,marker),1) is distinct from 2 or position('grant_admin' in d)=0 then
  raise exception 'Unexpected moderation definition';
 end if;
 execute replace(d,marker,$guard$if p_action='grant_admin' then
  raise exception 'Administrator appointment disabled' using errcode='42501';
 end if;
 $guard$||marker);
 d:=pg_get_functiondef('public.nakgo_admin_page(text,integer,text,text,jsonb)'::regprocedure);
 marker:='elsif p_section=''users'' then';
 if array_length(string_to_array(d,marker),1) is distinct from 2 then
  raise exception 'Unexpected admin page definition';
 end if;
 execute replace(d,marker,marker||$guard$
  if (select count(*) from private.admin_members where active)<>1 or not exists(
   select 1 from private.data_access_grants where user_id=auth.uid() and capability='privacy_cases'
  ) then raise exception 'Restricted' using errcode='42501'; end if;
 $guard$);
end $migration$;
commit;
