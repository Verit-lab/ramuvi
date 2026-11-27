-- ADR-0087: additive, independent teacher library of declarative resources.
-- Immutable revision payloads, no cascading delete, no changes to legacy resources.
create table interactive_resources (
    id uuid primary key,
    owner_ref varchar(120) not null,
    archived_at timestamptz,
    created_at timestamptz not null default now()
);
create index ix_interactive_resources_owner on interactive_resources(owner_ref, created_at desc, id);

create table interactive_resource_revisions (
    resource_id uuid not null references interactive_resources(id),
    revision integer not null check (revision between 1 and 128),
    contract_version integer not null check (contract_version = 1),
    document_json text not null,
    size_bytes integer not null check (size_bytes between 1 and 65536),
    sha256 varchar(64) not null check (sha256 ~ '^[0-9a-f]{64}$'),
    created_at timestamptz not null default now(),
    primary key (resource_id, revision),
    constraint ck_interactive_revision_size check (octet_length(document_json) = size_bytes)
);

-- The application never updates/deletes revision rows. Enforce that invariant even
-- for accidental SQL writes by the application role. Restore inserts remain allowed.
create function reject_interactive_revision_mutation() returns trigger
language plpgsql as $$
begin
    raise exception 'interactive revisions are immutable' using errcode = '23514';
end;
$$;
create trigger interactive_revision_immutable
before update or delete on interactive_resource_revisions
for each row execute function reject_interactive_revision_mutation();
