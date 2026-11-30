-- Widen only the two existing bounds; preserve rows, column types and defaults.
-- Candidate successor of V84 and V85, not deployable as v0.13.4.
alter table word_cloud_rounds
    drop constraint ck_word_cloud_round_max_words,
    add constraint ck_word_cloud_round_max_words check (max_words_per_participant between 1 and 10);
alter table activity_steps
    drop constraint ck_activity_steps_word_cloud_max_words,
    add constraint ck_activity_steps_word_cloud_max_words
        check (word_cloud_max_words is null or word_cloud_max_words between 1 and 10);
