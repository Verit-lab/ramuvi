-- ADR-0088. Explicit contextual placements; V77 remains unchanged.
create table journey_interactive_bindings (
    stage_id uuid not null references journey_stages(id),
    slot varchar(32) not null check (slot ~ '^[a-z][a-z0-9_]{0,31}$' and slot not in ('constructor','prototype','__proto__')),
    position integer not null check (position between 0 and 7),
    resource_id uuid not null,
    revision integer not null,
    primary key (stage_id, slot),
    unique (stage_id, position),
    foreign key (resource_id, revision) references interactive_resource_revisions(resource_id, revision)
);
create index ix_journey_interactive_revision on journey_interactive_bindings(resource_id, revision);

-- Transitional database guard: older application binaries must not publish
-- drafts containing resources they do not know how to deliver.
create function guard_interactive_draft_publication() returns trigger
language plpgsql as $$
begin
    if new.status = 'PUBLISHED' and exists (
        select 1 from journey_interactive_bindings b
        join journey_stages s on s.id=b.stage_id where s.journey_id=new.id
    ) then
        raise exception 'interactive delivery not enabled' using errcode='23514';
    end if;
    return new;
end;
$$;
create trigger interactive_draft_publication_guard
before update of status on journeys
for each row execute function guard_interactive_draft_publication();

-- No legacy snapshot replacement of a bound stage. Explicit detach first.
create function guard_interactive_stage_snapshot() returns trigger
language plpgsql as $$
begin
    if (old.resource_snapshot_body is distinct from new.resource_snapshot_body
        or old.resource_snapshot_format is distinct from new.resource_snapshot_format
        or old.learning_resource_id is distinct from new.learning_resource_id
        or old.activity_id is distinct from new.activity_id
        or old.item_type is distinct from new.item_type
        or old.completion_rule is distinct from new.completion_rule
        or old.journey_id is distinct from new.journey_id)
       and exists (select 1 from journey_interactive_bindings where stage_id=old.id)
    then
        raise exception 'detach interactive bindings before editing stage' using errcode='23514';
    end if;
    return new;
end;
$$;
create trigger interactive_stage_snapshot_guard
before update on journey_stages
for each row execute function guard_interactive_stage_snapshot();

-- The same Journey lock serializes placement writes and publication, even
-- when a different application instance writes through SQL.
create function guard_interactive_binding_draft() returns trigger
language plpgsql as $$
declare parent_status text;
begin
    select j.status into parent_status from journeys j
      join journey_stages s on s.journey_id=j.id where s.id=new.stage_id
      for update of j;
    if parent_status is distinct from 'DRAFT' then
        raise exception 'interactive placement requires draft' using errcode='23514';
    end if;
    return new;
end;
$$;
create trigger interactive_binding_draft_guard
before insert or update on journey_interactive_bindings
for each row execute function guard_interactive_binding_draft();
