-- B7/K6b: yedek rolünün sayım fonksiyonu, kapsam dışı "bekleyen" tabloları da sayar (ops/backup/scope.json →
-- excluded.guard_stop_if_rows_pending). Önceden bu tablolar Production'da var olduğu için (auth.instances, Storage kova
-- yaşam döngüsü ve analitik/vektör kovası tabloları) B7 dökümü "sayılamadı" diyerek guards aşamasında duruyordu.
-- Yalnız KESİN SATIR SAYISI döner, içerik okunmaz. Liste yalnız EKLENİR; mevcut tabloların sayımı, "RLS etkinse hata"
-- kuralı, sahip, search_path ve EXECUTE yetkileri değişmez (create or replace sahibi ve ACL'yi korur). Satır görünürse
-- döküm yine durur. Ekleyici sınıf: yeni sorgu yok, şema ve veri değişmez.
begin;

create or replace function private.nakgo_backup_guard_counts() returns jsonb language plpgsql stable security definer
 set search_path = pg_catalog, pg_temp as $$
declare r jsonb:='{}'; n bigint;
begin
 if to_regclass('auth.webauthn_credentials') is not null then if row_security_active('auth.webauthn_credentials') then raise exception 'RLS etkin: auth.webauthn_credentials'; end if; select count(*) into n from auth.webauthn_credentials; r:=r||jsonb_build_object('auth.webauthn_credentials',n); end if;
 if to_regclass('auth.oauth_clients') is not null then if row_security_active('auth.oauth_clients') then raise exception 'RLS etkin: auth.oauth_clients'; end if; select count(*) into n from auth.oauth_clients; r:=r||jsonb_build_object('auth.oauth_clients',n); end if;
 if to_regclass('auth.oauth_authorizations') is not null then if row_security_active('auth.oauth_authorizations') then raise exception 'RLS etkin: auth.oauth_authorizations'; end if; select count(*) into n from auth.oauth_authorizations; r:=r||jsonb_build_object('auth.oauth_authorizations',n); end if;
 if to_regclass('auth.oauth_consents') is not null then if row_security_active('auth.oauth_consents') then raise exception 'RLS etkin: auth.oauth_consents'; end if; select count(*) into n from auth.oauth_consents; r:=r||jsonb_build_object('auth.oauth_consents',n); end if;
 if to_regclass('auth.saml_providers') is not null then if row_security_active('auth.saml_providers') then raise exception 'RLS etkin: auth.saml_providers'; end if; select count(*) into n from auth.saml_providers; r:=r||jsonb_build_object('auth.saml_providers',n); end if;
 if to_regclass('auth.sso_providers') is not null then if row_security_active('auth.sso_providers') then raise exception 'RLS etkin: auth.sso_providers'; end if; select count(*) into n from auth.sso_providers; r:=r||jsonb_build_object('auth.sso_providers',n); end if;
 if to_regclass('auth.sso_domains') is not null then if row_security_active('auth.sso_domains') then raise exception 'RLS etkin: auth.sso_domains'; end if; select count(*) into n from auth.sso_domains; r:=r||jsonb_build_object('auth.sso_domains',n); end if;
 if to_regclass('auth.custom_oauth_providers') is not null then if row_security_active('auth.custom_oauth_providers') then raise exception 'RLS etkin: auth.custom_oauth_providers'; end if; select count(*) into n from auth.custom_oauth_providers; r:=r||jsonb_build_object('auth.custom_oauth_providers',n); end if;
 if to_regclass('auth.scim_users') is not null then if row_security_active('auth.scim_users') then raise exception 'RLS etkin: auth.scim_users'; end if; select count(*) into n from auth.scim_users; r:=r||jsonb_build_object('auth.scim_users',n); end if;
 if to_regclass('auth.scim_tokens') is not null then if row_security_active('auth.scim_tokens') then raise exception 'RLS etkin: auth.scim_tokens'; end if; select count(*) into n from auth.scim_tokens; r:=r||jsonb_build_object('auth.scim_tokens',n); end if;
 if to_regclass('vault.secrets') is not null then if row_security_active('vault.secrets') then raise exception 'RLS etkin: vault.secrets'; end if; select count(*) into n from vault.secrets; r:=r||jsonb_build_object('vault.secrets',n); end if;
 if to_regclass('auth.mfa_recovery_code_sets') is not null then if row_security_active('auth.mfa_recovery_code_sets') then raise exception 'RLS etkin: auth.mfa_recovery_code_sets'; end if; select count(*) into n from auth.mfa_recovery_code_sets; r:=r||jsonb_build_object('auth.mfa_recovery_code_sets',n); end if;
 if to_regclass('auth.mfa_recovery_codes') is not null then if row_security_active('auth.mfa_recovery_codes') then raise exception 'RLS etkin: auth.mfa_recovery_codes'; end if; select count(*) into n from auth.mfa_recovery_codes; r:=r||jsonb_build_object('auth.mfa_recovery_codes',n); end if;
 if to_regclass('auth.audit_log_entries') is not null then if row_security_active('auth.audit_log_entries') then raise exception 'RLS etkin: auth.audit_log_entries'; end if; select count(*) into n from auth.audit_log_entries; r:=r||jsonb_build_object('auth.audit_log_entries',n); end if;
 if to_regclass('storage.objects') is not null then if row_security_active('storage.objects') then raise exception 'RLS etkin: storage.objects'; end if; select count(*) into n from storage.objects; r:=r||jsonb_build_object('storage.objects',n); end if;
 if to_regclass('pg_catalog.pg_largeobject_metadata') is not null then if row_security_active('pg_catalog.pg_largeobject_metadata') then raise exception 'RLS etkin: pg_catalog.pg_largeobject_metadata'; end if; select count(*) into n from pg_catalog.pg_largeobject_metadata; r:=r||jsonb_build_object('pg_largeobject_metadata',n); end if;
 if to_regclass('auth.instances') is not null then if row_security_active('auth.instances') then raise exception 'RLS etkin: auth.instances'; end if; select count(*) into n from auth.instances; r:=r||jsonb_build_object('auth.instances',n); end if;
 if to_regclass('storage.prefixes') is not null then if row_security_active('storage.prefixes') then raise exception 'RLS etkin: storage.prefixes'; end if; select count(*) into n from storage.prefixes; r:=r||jsonb_build_object('storage.prefixes',n); end if;
 if to_regclass('storage.buckets_analytics') is not null then if row_security_active('storage.buckets_analytics') then raise exception 'RLS etkin: storage.buckets_analytics'; end if; select count(*) into n from storage.buckets_analytics; r:=r||jsonb_build_object('storage.buckets_analytics',n); end if;
 if to_regclass('storage.buckets_vectors') is not null then if row_security_active('storage.buckets_vectors') then raise exception 'RLS etkin: storage.buckets_vectors'; end if; select count(*) into n from storage.buckets_vectors; r:=r||jsonb_build_object('storage.buckets_vectors',n); end if;
 if to_regclass('storage.vector_indexes') is not null then if row_security_active('storage.vector_indexes') then raise exception 'RLS etkin: storage.vector_indexes'; end if; select count(*) into n from storage.vector_indexes; r:=r||jsonb_build_object('storage.vector_indexes',n); end if;
 if to_regclass('storage.iceberg_namespaces') is not null then if row_security_active('storage.iceberg_namespaces') then raise exception 'RLS etkin: storage.iceberg_namespaces'; end if; select count(*) into n from storage.iceberg_namespaces; r:=r||jsonb_build_object('storage.iceberg_namespaces',n); end if;
 if to_regclass('storage.iceberg_tables') is not null then if row_security_active('storage.iceberg_tables') then raise exception 'RLS etkin: storage.iceberg_tables'; end if; select count(*) into n from storage.iceberg_tables; r:=r||jsonb_build_object('storage.iceberg_tables',n); end if;
 if to_regclass('storage.bucket_lifecycle_states') is not null then if row_security_active('storage.bucket_lifecycle_states') then raise exception 'RLS etkin: storage.bucket_lifecycle_states'; end if; select count(*) into n from storage.bucket_lifecycle_states; r:=r||jsonb_build_object('storage.bucket_lifecycle_states',n); end if;
 if to_regclass('storage.lifecycle_abandoned_artifacts') is not null then if row_security_active('storage.lifecycle_abandoned_artifacts') then raise exception 'RLS etkin: storage.lifecycle_abandoned_artifacts'; end if; select count(*) into n from storage.lifecycle_abandoned_artifacts; r:=r||jsonb_build_object('storage.lifecycle_abandoned_artifacts',n); end if;
 return r;
end $$;

commit;
