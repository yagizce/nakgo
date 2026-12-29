begin;
revoke execute on function public.nakgo_admin_tools(text,jsonb) from authenticated;
do $$begin if exists(select 1 from private.panel_activity_limits where until_at>now()) then raise exception 'Review active restrictions';end if;end$$;
CREATE OR REPLACE FUNCTION private.account_suspended(p_user uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select exists(select 1 from private.account_moderation where user_id=p_user and suspended);
$function$
;
commit;
