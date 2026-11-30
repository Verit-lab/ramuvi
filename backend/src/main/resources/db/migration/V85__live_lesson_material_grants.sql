-- Candidate: independent lesson-scoped grants over existing immutable Library snapshots.
-- V84 is reserved for assessment revision. Do not deploy ahead of V84.
create table live_lesson_material_grants (
    id uuid primary key,
    session_id uuid not null references class_sessions(id) on delete cascade,
    snapshot_id uuid not null references learning_resource_snapshots(id) on delete restrict,
    source_resource_id uuid not null,
    granted_at timestamptz not null default clock_timestamp(),
    revoked_at timestamptz,
    constraint ck_lesson_material_revocation check (revoked_at is null or revoked_at >= granted_at)
);
create unique index uk_live_lesson_material_active
    on live_lesson_material_grants(session_id, source_resource_id) where revoked_at is null;
create index idx_live_lesson_material_resource_active
    on live_lesson_material_grants(source_resource_id) where revoked_at is null;
