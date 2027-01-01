-- #203 has redacted_at only. Never ignore a second redaction or publication clock.
begin;
set local lock_timeout='5s';
do $upgrade$
declare
  d text;
  target regprocedure;
  alias_name text;
  predicate text;
  marker constant text := $marker$coalesce((to_jsonb(l)->>'published_at')::timestamptz,l.created_at)$marker$;
begin
  if exists(select 1 from pg_attribute where attrelid='public.listings'::regclass
            and attname in ('published_at','content_redacted_at') and not attisdropped)
     or not exists(select 1 from pg_attribute where attrelid='public.listings'::regclass
            and attname='redacted_at' and atttypid='timestamptz'::regtype and not attisdropped)
  then raise exception 'Review listing timestamps before applying metrics optimization'; end if;
  foreach target in array array['public.nakgo_admin_tools(text,jsonb)'::regprocedure,
                                'public.nakgo_my_listings(bigint)'::regprocedure] loop
    d:=pg_get_functiondef(target);
    if target='public.nakgo_admin_tools(text,jsonb)'::regprocedure then
      if array_length(string_to_array(d,marker),1) is distinct from 2 then
        raise exception 'Unexpected metrics definition';
      end if;
      d:=replace(d,marker,'l.created_at');
      alias_name:='l';
      predicate:=$pair$(to_jsonb(l)->>'content_redacted_at') is null and (to_jsonb(l)->>'redacted_at') is null$pair$;
      if array_length(string_to_array(d,predicate),1) is distinct from 5 then
        raise exception 'Unexpected admin redaction predicates';
      end if;
    else
      alias_name:='x';
      d:=replace(d,chr(13),'');
      predicate:=$pair$to_jsonb(x)->>'content_redacted_at' is null
    and to_jsonb(x)->>'redacted_at' is null$pair$;
      if array_length(string_to_array(d,predicate),1) is distinct from 2 then
        raise exception 'Unexpected owner redaction predicate';
      end if;
    end if;
    execute replace(d,predicate,alias_name||'.redacted_at is null');
  end loop;
end $upgrade$;
commit;
