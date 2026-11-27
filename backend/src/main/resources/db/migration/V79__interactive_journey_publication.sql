-- ADR-0090: additive publication contract. Existing V77/V78 checksums stay intact.
-- The transaction-local acknowledgement is a compatibility guard, NOT authentication.
alter table journeys add column interactive_publication_version smallint not null default 0
    check (interactive_publication_version in (0,1));

create or replace function guard_interactive_draft_publication() returns trigger
language plpgsql as $$
declare placements integer;
begin
    if new.status = 'PUBLISHED' and old.status is distinct from 'PUBLISHED' then
        select count(*) into placements from journey_interactive_bindings b
          join journey_stages s on s.id=b.stage_id where s.journey_id=new.id;
        if placements > 0 then
            if old.status <> 'DRAFT'
                or current_setting('ramuvi.interactive_publication_v1', true) is distinct from new.id::text
                or placements > 64
                or exists (select 1 from journey_interactive_bindings b
                    join journey_stages s on s.id=b.stage_id
                    where s.journey_id=new.id and (s.item_type <> 'CONTENT'
                       or s.completion_rule <> 'MANUAL' or s.activity_id is not null
                       or (s.learning_resource_id is not null and s.resource_snapshot_format is distinct from 'MARKDOWN')))
            then
                raise exception 'interactive publication contract v1 required' using errcode='23514';
            end if;
            new.interactive_publication_version := 1;
        end if;
    end if;
    return new;
end;
$$;

-- V78 allowed direct DELETE, and an UPDATE could move a binding out of a published
-- stage by checking only NEW.stage_id. Protect both directions; no new write path.
create or replace function guard_interactive_binding_draft() returns trigger
language plpgsql as $$
declare parent_status text;
declare parent_stage uuid;
begin
    if tg_op = 'UPDATE' and old.stage_id is distinct from new.stage_id then
        raise exception 'interactive placement cannot move between stages' using errcode='23514';
    end if;
    if tg_op = 'DELETE' then parent_stage := old.stage_id;
    else parent_stage := new.stage_id; end if;
    select j.status into parent_status from journeys j
      join journey_stages s on s.journey_id=j.id where s.id=parent_stage
      for update of j;
    if parent_status is distinct from 'DRAFT' then
        raise exception 'interactive placement requires draft' using errcode='23514';
    end if;
    if tg_op = 'DELETE' then return old; end if;
    return new;
end;
$$;
create trigger interactive_binding_delete_guard
before delete on journey_interactive_bindings
for each row execute function guard_interactive_binding_draft();

-- Prevent legacy snapshot changes that V78 did not cover on bound stages.
create or replace function guard_interactive_stage_snapshot() returns trigger
language plpgsql as $$
begin
    if (old.resource_snapshot_body is distinct from new.resource_snapshot_body
        or old.resource_snapshot_format is distinct from new.resource_snapshot_format
        or old.resource_snapshot_source_url is distinct from new.resource_snapshot_source_url
        or old.resource_snapshot_source_label is distinct from new.resource_snapshot_source_label
        or old.resource_snapshot_revision is distinct from new.resource_snapshot_revision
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
