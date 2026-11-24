-- v0.12.4 PR C (R-08): recuperação segura do link de ingresso pelo professor.
-- Migration ADITIVA. V74 fica reservada à PR D (Spring Session JDBC); esta migration
-- não depende dela.
--
-- Somente links NOVOS, emitidos com APP_JOIN_LINK_RECOVERY_ENABLED=true, recebem o token
-- cifrado (AES-256-GCM, iv||ciphertext||tag, AAD = link+turma+kid). A chave fica fora do
-- banco (variável de ambiente); token_key_id guarda só o identificador da chave.
-- Links antigos ficam com as colunas nulas: continuam válidos pelo hash, mas não são
-- recuperáveis. Revogar/rotacionar/expirar apaga o cifrado (crypto-shredding por linha).
alter table classroom_join_links
    add column token_ciphertext bytea,
    add column token_key_id varchar(32);

alter table classroom_join_links
    add constraint ck_classroom_join_link_secret_pair
        check ((token_ciphertext is null) = (token_key_id is null)),
    add constraint ck_classroom_join_link_secret_size
        check (token_ciphertext is null or octet_length(token_ciphertext) between 29 and 256),
    -- Um link revogado nunca mantém segredo recuperável.
    add constraint ck_classroom_join_link_revoked_shredded
        check (revoked_at is null or token_ciphertext is null);
