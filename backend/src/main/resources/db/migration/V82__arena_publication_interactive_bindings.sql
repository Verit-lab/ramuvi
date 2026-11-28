-- ADR-0093: immutable, contextual references for Arena publication snapshots.
alter table arena_material_publications
    add column interactive_count integer not null default 0 check (interactive_count between 0 and 8),
    add column interactive_sealed boolean not null default true,
    add constraint arena_material_interactive_format check (interactive_count=0 or format='MARKDOWN');

create table arena_publication_interactive_bindings (
    publication_id uuid not null references arena_material_publications(id) on delete cascade,
    slot varchar(32) not null check (slot ~ '^[a-z][a-z0-9_]{0,31}$' and slot not in ('constructor','prototype','__proto__')),
    position integer not null check (position between 0 and 7),
    resource_id uuid not null,
    revision integer not null,
    primary key(publication_id,slot),
    unique(publication_id,position),
    foreign key(resource_id,revision) references interactive_resource_revisions(resource_id,revision)
);
create index idx_arena_publication_interactive_revision on arena_publication_interactive_bindings(resource_id,revision);

create function guard_arena_publication_interactive_binding() returns trigger language plpgsql as $$
declare expected integer;
begin
    if tg_op='DELETE' then
        -- Preserve the existing parent/session deletion cascade; never remove a live reference.
        if not exists(select 1 from arena_material_publications where id=old.publication_id) then return old; end if;
        raise exception 'publication interactive references are immutable' using errcode='23514';
    end if;
    if tg_op='UPDATE' then
        raise exception 'publication interactive references are immutable' using errcode='23514';
    end if;
    select interactive_count into expected from arena_material_publications
        where id=new.publication_id and not interactive_sealed and status='ACTIVE' for update;
    if not found or new.position>=expected then
        raise exception 'publication is sealed or position is invalid' using errcode='23514';
    end if;
    return new;
end;
$$;
create trigger arena_publication_interactive_binding_guard before insert or update or delete
on arena_publication_interactive_bindings for each row execute function guard_arena_publication_interactive_binding();

create function guard_arena_publication_interactive_seal() returns trigger language plpgsql as $$
begin
    if old.interactive_count is distinct from new.interactive_count
        or (old.interactive_sealed and not new.interactive_sealed)
        or (old.interactive_count>0 and (old.snapshot_body is distinct from new.snapshot_body
            or old.format is distinct from new.format or old.resource_id is distinct from new.resource_id
            or old.resource_revision is distinct from new.resource_revision
            or old.session_id is distinct from new.session_id)) then
        raise exception 'publication interactive manifest is immutable' using errcode='23514';
    end if;
    return new;
end;
$$;
create trigger arena_publication_interactive_seal_guard before update on arena_material_publications
for each row execute function guard_arena_publication_interactive_seal();

-- Deferred so the parent and pins can be inserted and sealed in one transaction.
create function check_arena_publication_interactive_complete() returns trigger language plpgsql as $$
begin
    if exists(select 1 from arena_material_publications p where p.id=new.id
        and (not p.interactive_sealed or p.interactive_count<>
            (select count(*) from arena_publication_interactive_bindings b where b.publication_id=p.id))) then
        raise exception 'publication interactive manifest is incomplete' using errcode='23514';
    end if;
    return null;
end;
$$;
create constraint trigger arena_publication_interactive_complete
after insert or update on arena_material_publications deferrable initially deferred
for each row execute function check_arena_publication_interactive_complete();
