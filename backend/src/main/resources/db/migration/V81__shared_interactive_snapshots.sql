-- ADR-0091: references in the immutable representation granted by a share.
create table snapshot_interactive_bindings (
    snapshot_id uuid not null references learning_resource_snapshots(id),
    slot varchar(32) not null check (slot ~ '^[a-z][a-z0-9_]{0,31}$' and slot not in ('constructor','prototype','__proto__')),
    position integer not null check (position between 0 and 7),
    resource_id uuid not null,
    revision integer not null,
    primary key(snapshot_id,slot),
    unique(snapshot_id,position),
    foreign key(resource_id,revision) references interactive_resource_revisions(resource_id,revision)
);
create index idx_snapshot_interactive_revision on snapshot_interactive_bindings(resource_id,revision);

-- Snapshot bindings can only be installed before a link/item grants that snapshot.
create function guard_snapshot_interactive_binding() returns trigger language plpgsql as $$
begin
    if tg_op <> 'INSERT' then
        raise exception 'snapshot interactive references are immutable' using errcode='23514';
    end if;
    perform id from learning_resource_snapshots where id=new.snapshot_id and format='MARKDOWN' for update;
    if not found or exists(select 1 from library_share_links where snapshot_id=new.snapshot_id)
        or exists(select 1 from student_library_items where snapshot_id=new.snapshot_id) then
        raise exception 'snapshot already granted or incompatible' using errcode='23514';
    end if;
    return new;
end;
$$;
create trigger snapshot_interactive_binding_guard before insert or update or delete on snapshot_interactive_bindings
for each row execute function guard_snapshot_interactive_binding();
