-- ADR-0099 (v0.14): equipes da aula e instantâneo de equipe no ledger de XP.
-- Aditiva e inerte com APP_SESSION_TEAMS_ENABLED=false. Sem cascade global (ADR-0042):
-- o hard delete da turma remove membros e equipes explicitamente.
create table session_teams (
    id uuid primary key,
    session_id uuid not null references class_sessions(id),
    name varchar(40) not null,
    color_key varchar(20) not null,
    shape_key varchar(20) not null,
    position integer not null,
    created_at timestamptz not null default clock_timestamp(),
    archived_at timestamptz,
    constraint ck_session_team_name check (length(btrim(name)) between 1 and 40),
    constraint ck_session_team_position check (position >= 0)
);
create unique index uk_session_team_name_active
    on session_teams(session_id, lower(btrim(name))) where archived_at is null;
create unique index uk_session_team_identity_active
    on session_teams(session_id, color_key, shape_key) where archived_at is null;
create index idx_session_teams_session on session_teams(session_id);

create table session_team_members (
    session_id uuid not null references class_sessions(id),
    participant_id uuid not null references session_participants(id),
    team_id uuid not null references session_teams(id),
    assigned_at timestamptz not null default clock_timestamp(),
    primary key (session_id, participant_id)
);
create index idx_session_team_members_team on session_team_members(team_id);

-- Instantâneo: a equipe do aluno no momento do lançamento. Eventos anteriores ficam nulos.
alter table score_events add column team_id uuid references session_teams(id);
create index idx_score_events_session_team on score_events(session_id, team_id) where team_id is not null;
