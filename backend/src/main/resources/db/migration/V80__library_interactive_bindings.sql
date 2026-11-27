-- ADR-0091: typed placements for a Library material. Revisions stay in V77.
create table library_interactive_bindings (
    material_id uuid not null references learning_resources(id),
    slot varchar(32) not null check (slot ~ '^[a-z][a-z0-9_]{0,31}$' and slot not in ('constructor','prototype','__proto__')),
    position integer not null check (position between 0 and 7),
    resource_id uuid not null,
    revision integer not null,
    primary key (material_id,slot),
    unique (material_id,position),
    foreign key (resource_id,revision) references interactive_resource_revisions(resource_id,revision)
);
create index idx_library_interactive_revision on library_interactive_bindings(resource_id,revision);

-- Legacy editors cannot invalidate a composition. The new service replaces the
-- references and canonical body together under the parent lock in one transaction.
create function guard_library_interactive_body() returns trigger language plpgsql as $$
begin
    if (old.body is distinct from new.body or old.format is distinct from new.format
        or old.source_url is distinct from new.source_url or old.source_label is distinct from new.source_label
        or old.revision is distinct from new.revision)
       and exists(select 1 from library_interactive_bindings where material_id=old.id)
    then
        raise exception 'edit composed material through composition service' using errcode='23514';
    end if;
    return new;
end;
$$;
create trigger library_interactive_body_guard before update on learning_resources
for each row execute function guard_library_interactive_body();

create function guard_library_interactive_placement() returns trigger language plpgsql as $$
declare parent_id uuid;
declare eligible boolean;
begin
    if tg_op='UPDATE' and old.material_id is distinct from new.material_id then
        raise exception 'interactive placement cannot move between materials' using errcode='23514';
    end if;
    if tg_op='DELETE' then parent_id:=old.material_id; else parent_id:=new.material_id; end if;
    select library_visible and archived_at is null and classroom_id is null and format='MARKDOWN'
      into eligible from learning_resources where id=parent_id for update;
    if eligible is distinct from true then
        raise exception 'interactive placement requires active Markdown library material' using errcode='23514';
    end if;
    if tg_op='DELETE' then return old; end if;
    return new;
end;
$$;
create trigger library_interactive_placement_guard before insert or update or delete on library_interactive_bindings
for each row execute function guard_library_interactive_placement();
