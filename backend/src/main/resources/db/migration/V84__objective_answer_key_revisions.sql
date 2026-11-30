-- Additive: canonical key revision, individual annulment, immutable live key and audit.
alter table activity_questions add column key_revision integer not null default 0 check (key_revision >= 0);
alter table activity_questions add column individually_annulled boolean not null default false;
alter table quiz_rounds add column answer_key_snapshot text;
update quiz_rounds r set answer_key_snapshot=q.answer_json from activity_questions q where q.id=r.question_id;
alter table submission_assessments add column score_revised_at timestamptz;

create table objective_key_revisions (
    id uuid primary key,
    activity_id uuid not null references activities(id) on delete restrict,
    question_id uuid not null references activity_questions(id) on delete restrict,
    revision integer not null check (revision > 0),
    previous_key text,
    new_key text not null,
    previous_annulled boolean not null,
    new_annulled boolean not null,
    reason varchar(500) not null,
    actor varchar(255) not null,
    created_at timestamptz not null,
    affected integer not null check (affected >= 0),
    preserved integer not null check (preserved >= 0),
    unique(question_id, revision)
);
create index ix_objective_key_revisions_activity on objective_key_revisions(activity_id,created_at desc);
create table objective_score_revisions (
    revision_id uuid not null references objective_key_revisions(id) on delete restrict,
    submission_id uuid not null references activity_submissions(id) on delete restrict,
    previous_points numeric(8,2) not null,
    new_points numeric(8,2) not null,
    was_published boolean not null,
    primary key(revision_id, submission_id)
);
