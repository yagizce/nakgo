-- Transition only. Preserve live expiry, moderation and ACL rules on these three functions.
begin;
do $migration$
declare
  f regprocedure;
  source text;
  old_check constant text := 'where id=actor and email_confirmed_at is not null';
  new_check constant text := $check$where id=actor and is_anonymous is false and
    (email_confirmed_at is not null or (phone_confirmed_at is not null and phone ~ '^90[5][0-9]{9}$'))$check$;
begin
  foreach f in array array['public.nakgo_listing_contact(bigint,text)',
    'public.nakgo_set_favorite(bigint,boolean)','private.route_alert_actor()']::regprocedure[]
  loop
    source := pg_get_functiondef(f);
    if array_length(string_to_array(source,old_check),1) is distinct from 2 then
      raise exception 'Unexpected account check in %', f;
    end if;
    execute replace(source,old_check,new_check);
  end loop;
end $migration$;
commit;
