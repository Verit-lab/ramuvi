-- R5d candidate. V88 reserved for teams reconciliation; do not deploy before ordering is resolved.
create table activity_availability (
    id uuid primary key,
    activity_id uuid not null unique references activities(id) on delete cascade,
    published_at timestamptz not null,
    opens_at timestamptz,
    closes_at timestamptz,
    revoked_at timestamptz,
    published_by varchar(180) not null,
    revoked_by varchar(180),
    version bigint not null default 0,
    constraint ck_activity_availability_dates check (
        (closes_at is null or published_at < closes_at) and
        (opens_at is null or closes_at is null or opens_at < closes_at) and
        (revoked_at is null or revoked_at >= published_at)
    ),
    constraint ck_activity_availability_revoked_by check ((revoked_at is null) = (revoked_by is null))
);
