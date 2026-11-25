-- v0.13.0 I2 (ADR-0081): metadata of immutable content media. Additive only.
-- Bytes live in the media volume, addressed by sha256; this row is inserted only after the
-- file exists with a verified hash. References live in immutable content bodies
-- ("ramuvi-asset:<id>"); no row is ever deleted automatically in v0.13.0.
create table content_assets (
    id uuid primary key,
    owner_ref varchar(120) not null,
    sha256 char(64) not null check (sha256 ~ '^[0-9a-f]{64}$'),
    mime_type varchar(40) not null check (mime_type in ('image/png', 'image/jpeg', 'image/webp', 'image/svg+xml')),
    size_bytes bigint not null check (size_bytes > 0),
    width integer check (width is null or width > 0),
    height integer check (height is null or height > 0),
    created_at timestamptz not null default now(),
    constraint uq_content_assets_owner_sha unique (owner_ref, sha256)
);

create index ix_content_assets_sha256 on content_assets (sha256);
