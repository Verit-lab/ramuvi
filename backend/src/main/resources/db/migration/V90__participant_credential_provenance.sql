-- Candidate: follows reserved V88 and V89. Do not infer identity of historical tokens.
alter table session_participants add column access_identity_id uuid;
-- Existing tokens of linked students have no trustworthy provenance. Require a fresh member join.
update session_participants p
   set access_token_hash=null, connected=false, left_at=clock_timestamp()
 where p.access_token_hash is not null
   and exists (select 1 from class_sessions s where s.id=p.session_id and s.status='ACTIVE')
   and exists (select 1 from student_accounts a where a.student_id=p.student_id);
alter table session_participants add constraint ck_participant_access_identity
    check (access_identity_id is null or access_token_hash is not null);
-- Identity identifier deliberately retained even if its identity row is deleted:
-- a verified credential must never become a legacy credential through ON DELETE SET NULL.
