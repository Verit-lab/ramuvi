-- ADR-0099: enforce session scope independently of application validation.
-- Existing V91 is immutable; invalid existing references fail migration, never get rewritten.
alter table session_teams add constraint uk_session_team_scope unique (session_id, id);
alter table session_participants add constraint uk_session_participant_scope unique (session_id, id);

alter table session_team_members
    add constraint fk_team_member_team_scope foreign key (session_id, team_id)
        references session_teams(session_id, id),
    add constraint fk_team_member_participant_scope foreign key (session_id, participant_id)
        references session_participants(session_id, id);

alter table score_events
    add constraint ck_score_team_requires_session check (team_id is null or session_id is not null),
    add constraint fk_score_team_scope foreign key (session_id, team_id)
        references session_teams(session_id, id);
