-- Additive; reserve V82 for interactive Arena publication.
alter table assessment_criteria
    add column question_id uuid references activity_questions(id) on delete restrict,
    add column automatic boolean not null default false,
    add constraint ck_assessment_criterion_automatic_question check (not automatic or question_id is not null);

create unique index uk_assessment_criterion_question
    on assessment_criteria (assessment_id, question_id) where question_id is not null;
