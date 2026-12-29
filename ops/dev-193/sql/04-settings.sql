-- DEV 193 only. Expose exactly the three published values.
do $$begin
 if md5(pg_get_functiondef('public.nakgo_admin_tools(text,jsonb)'::regprocedure))<>'54c8a7fd6260891b286d5a51118f4341'
 or not exists(select 1 from private.panel_preferences where id and version=0 and announcement='' and not maintenance and fuel is null)
 then raise exception 'Unexpected settings or pending drafts';end if;
end$$;
create function public.nakgo_app_settings() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('announcement',announcement,'maintenance',maintenance,'fuel',fuel)
 from private.panel_preferences where id;
$$;
revoke all on function public.nakgo_app_settings() from public,anon,authenticated,service_role;
grant execute on function public.nakgo_app_settings() to anon,authenticated;
create function private.guard_listing_maintenance() returns trigger language plpgsql security definer set search_path='' as $$
declare paused boolean;
begin
 if tg_op='INSERT' or (new.status='active' and (old.status is distinct from 'active' or new.published_at is distinct from old.published_at)) then
  select maintenance into strict paused from private.panel_preferences where id for share;
  if paused is not false then raise exception 'Listing maintenance' using errcode='PT503';end if;
 end if;
 return new;
end$$;
revoke all on function private.guard_listing_maintenance() from public,anon,authenticated,service_role;
create trigger z_panel_maintenance before insert or update on public.listings for each row execute function private.guard_listing_maintenance();
