-- B7/K6b: yönetim verisi (ops/backup/scope.json → meta) için dışa aktarma fonksiyonları.
-- Önceden yalnız bootstrap kipi cron.job ve migration geçmişini doğrudan okuyabiliyordu; yedek rolünün bu tablolara
-- erişimi olmadığından B7/K6b kipi "meta" aşamasında duruyordu. Yedek rolü bu tabloları yine OKUYAMAZ (cron ve
-- supabase_migrations şemalarında USAGE'ı yoktur); satırları yalnız aşağıdaki sabit kapsamlı fonksiyonlardan alır.
-- Alınan sütunlar bootstrap kipindeki doğrudan sorgularla birebir aynıdır (tools/backup/scope-export.cjs → DIRECT_SQL;
-- test denetler):
--   cron.job: jobname, schedule, command_sha256, database, username, active. Komutun HAM METNİ ALINMAZ (içinde parola ya
--     da belirteç olabilir): yalnız boşlukları tek boşluğa indirgenmiş, kırpılmış metnin UTF-8 SHA-256'sı. Kurtarmada komut
--     repodaki migration'dan alınır ve bu özetle eşleştirilir (tools/backup/restore-meta.cjs). jobid, nodename, nodeport
--     alınmaz.
--   supabase_migrations.schema_migrations: version, name. Migration SQL metni (statements) ALINMAZ.
-- Hepsi salt okunurdur (stable, yazma yok, dinamik SQL yok), search_path pg_catalog, pg_temp ile sabittir. Tablo yoksa
-- satır dönmez (döküm tablo varlığını ayrıca katalogdan denetler). Sahip rol için RLS etkinse HATA verir: eksik satır
-- sessizce dönmez, döküm durur. PUBLIC ve sahip dışındaki her role kapalıdır; EXECUTE yalnız rol betiğiyle verilir.
begin;

create function private.nakgo_backup_cron_job() returns setof jsonb language plpgsql stable security definer
 set search_path = pg_catalog, pg_temp as $$
begin
 if to_regclass('cron.job') is null then return; end if;
 if row_security_active('cron.job') then raise exception 'RLS etkin: cron.job eksik okunur'; end if;
 return query select jsonb_build_object('jobname',j.jobname,'schedule',j.schedule,
   'command_sha256',encode(sha256(convert_to(btrim(regexp_replace(j.command,'[ \t\n\r\f\v]+',' ','g'),' '),'UTF8')),'hex'),
   'database',j.database,'username',j.username,'active',j.active) from cron.job j order by j.jobname,j.jobid;
end $$;

create function private.nakgo_backup_migration_history() returns setof jsonb language plpgsql stable security definer
 set search_path = pg_catalog, pg_temp as $$
begin
 if to_regclass('supabase_migrations.schema_migrations') is null then return; end if;
 if row_security_active('supabase_migrations.schema_migrations') then raise exception 'RLS etkin: supabase_migrations.schema_migrations eksik okunur'; end if;
 return query select jsonb_build_object('version',m.version,'name',m.name) from supabase_migrations.schema_migrations m order by m.version;
end $$;

revoke all on function private.nakgo_backup_cron_job(),private.nakgo_backup_migration_history() from public;
-- Sahip dışındaki HER EXECUTE yetkisi geri alınır (20261118000000_backup_export.sql ile aynı kural): varsayılan yetkilerle
-- gelebilecek anon/authenticated/service_role ya da başka bir rol dahil.
do $$ declare r record; begin
 for r in select p.oid::regprocedure f,a.grantee g from pg_catalog.pg_proc p
   cross join lateral pg_catalog.aclexplode(p.proacl) a
   where p.pronamespace='private'::regnamespace and p.pronargs=0 and a.grantee<>p.proowner
     and p.proname in ('nakgo_backup_cron_job','nakgo_backup_migration_history') loop
  execute format('revoke all on function %s from %s',r.f,case when r.g=0 then 'public' else quote_ident(pg_catalog.pg_get_userbyid(r.g)) end);
 end loop;
end $$;
commit;
