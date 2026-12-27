-- Existing positive amount check remains in force for supplied weights.
begin;
-- An older archive branch requires non-null weight on intact rows and
-- null weight on redacted trucks. Never apply the main constraint there.
do $guard$
begin
    if exists (select 1 from pg_attribute where attrelid='public.listings'::regclass
               and attname='content_redacted_at' and not attisdropped)
       or exists (select 1 from pg_constraint where conrelid='public.listings'::regclass
                  and conname='listing_content_presence') then
        raise exception 'Archive schema detected. Reconcile with the main listing contract first.';
    end if;
end $guard$;
alter table public.listings
    add constraint listings_truck_capacity_required check (kind = 'load' or amount is not null),
    alter column amount drop not null;
commit;
