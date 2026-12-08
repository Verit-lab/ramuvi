#!/usr/bin/env bash

set -Eeuo pipefail

POSTGRES_IMAGE="${POSTGRES_IMAGE:-postgres:17-alpine}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
# By default verify the checked-out schema, not a stale V38 or V48 from
# earlier releases. ARENA_SCHEMA_VERSION intentionally supports historical dumps.
latest_migration="$(find "$PROJECT_ROOT/backend/src/main/resources/db/migration" -maxdepth 1 -name 'V[0-9]*__*.sql' -printf '%f\n' \
    | sed -nE 's/^V([0-9]+)__.*$/\1/p' | sort -n | tail -n 1)"
[[ "$latest_migration" =~ ^[0-9]+$ ]] || { echo 'Não foi possível detectar versão Flyway' >&2; exit 1; }
EXPECTED_SCHEMA_VERSION="${ARENA_SCHEMA_VERSION:-$latest_migration}"
CONTAINER_NAME="ramuvi-restore-check-$(date -u +%Y%m%d%H%M%S)-$$"
CHECK_USER="arena_restore_check"
CHECK_DATABASE="arena_restore_check"
CHECK_PASSWORD="restore-check-only-$$"

fail() {
  printf 'ERRO: %s\n' "$*" >&2
  exit 1
}

usage() {
  cat <<'EOF'
Uso: scripts/release/verify-backup.sh CAMINHO_DO_DUMP

Restaura o dump em um PostgreSQL 17 temporário e isolado, valida o histórico
Flyway até ARENA_SCHEMA_VERSION (default: versão mais recente do checkout)
e confirma os contratos persistentes críticos.
EOF
}

[[ ${1:-} != "-h" && ${1:-} != "--help" ]] || {
  usage
  exit 0
}
[[ $# -eq 1 ]] || fail "informe exatamente um arquivo de backup"

[[ "$EXPECTED_SCHEMA_VERSION" =~ ^[1-9][0-9]{0,5}$ ]] || fail "versão Flyway esperada inválida"
expected_versions="$(find "$PROJECT_ROOT/backend/src/main/resources/db/migration" -maxdepth 1 -name 'V[0-9]*__*.sql' -printf '%f\n' \
  | sed -nE 's/^V([0-9]+)__.*$/\1/p' | sort -n | awk -v head="$EXPECTED_SCHEMA_VERSION" '$1 <= head' | paste -sd, -)"
[[ -n "$expected_versions" && "${expected_versions##*,}" == "$EXPECTED_SCHEMA_VERSION" ]] || fail "versão Flyway esperada não registrada no checkout"
[[ "$expected_versions" == "$(printf '%s\n' "$expected_versions" | tr ',' '\n' | sort -nu | paste -sd, -)" ]] || fail "versões Flyway duplicadas no checkout"

backup_file="$1"
[[ -f "$backup_file" ]] || fail "backup não encontrado: $backup_file"
[[ -s "$backup_file" ]] || fail "backup vazio: $backup_file"

command -v docker >/dev/null 2>&1 || fail "Docker não encontrado"
command -v sha256sum >/dev/null 2>&1 || fail "sha256sum não encontrado"
docker info >/dev/null 2>&1 || fail "daemon Docker indisponível"

checksum_file="${backup_file}.sha256"
if [[ -f "$checksum_file" ]]; then
  python3 "$SCRIPT_DIR/verify-artifact-checksum.py" "$backup_file" || fail "checksum SHA-256 inválido"
else
  if [[ "${BACKUP_REQUIRE_CHECKSUM:-0}" == 1 ]]; then
    fail "checksum SHA-256 obrigatório ausente: $checksum_file"
  fi
  printf 'AVISO: checksum ausente; a integridade criptográfica não foi comprovada.\n' >&2
fi

cleanup() {
  docker rm --force "$CONTAINER_NAME" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker run   --detach   --rm   --network none   --name "$CONTAINER_NAME"   --env "POSTGRES_USER=$CHECK_USER"   --env "POSTGRES_PASSWORD=$CHECK_PASSWORD"   --env "POSTGRES_DB=$CHECK_DATABASE"   --env "PGPASSWORD=$CHECK_PASSWORD"   "$POSTGRES_IMAGE" >/dev/null

# v0.13.2: the image entrypoint first runs a TEMPORARY server on the Unix socket only (to run
# init scripts and create the database), stops it and starts the final server. A socket check
# could see the temporary server and the restore then failed with "the database system is
# shutting down". Only the final server listens on TCP, so readiness is checked on 127.0.0.1
# (loopback exists even with --network none) and every later command uses the same TCP path.
PGHOST_CHECK=127.0.0.1
ready=false
for _ in {1..30}; do
  if docker exec "$CONTAINER_NAME" sh -c     "pg_isready --host '$PGHOST_CHECK' --username '$CHECK_USER' --dbname postgres >/dev/null 2>&1 && psql --host '$PGHOST_CHECK' --tuples-only --no-align --username '$CHECK_USER' --dbname postgres --command "select 1 from pg_database where datname = '$CHECK_DATABASE'" | grep -qx 1"; then
    ready=true
    break
  fi
  sleep 1
done
$ready || fail "PostgreSQL temporário ou banco $CHECK_DATABASE não ficou pronto em 30 segundos"

docker exec -i "$CONTAINER_NAME" pg_restore --list < "$backup_file" >/dev/null
docker exec -i "$CONTAINER_NAME"   pg_restore     --host "$PGHOST_CHECK"     --username "$CHECK_USER"     --dbname "$CHECK_DATABASE"     --no-owner     --no-privileges     --exit-on-error < "$backup_file"

# The registered lineage can have intentional gaps (v0.14 reserves V88).
# Compare the exact successful numeric versions, not count == schema head.
# A missing version, duplicate row or unexpected version must still fail closed.
restored_versions="$(docker exec "$CONTAINER_NAME" psql -X --host "$PGHOST_CHECK" --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" --set ON_ERROR_STOP=1 --command "select coalesce(string_agg(version, ',' order by version::integer), '') from flyway_schema_history where success and version ~ '^[0-9]+$'")"
[[ "$restored_versions" == "$expected_versions" ]] || fail "histórico Flyway divergente: esperado [$expected_versions]; encontrado [$restored_versions]"
invalid_history="$(docker exec "$CONTAINER_NAME" psql -X --host "$PGHOST_CHECK" --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" --set ON_ERROR_STOP=1 --command "select count(*) from flyway_schema_history where not success or version is null or version !~ '^[0-9]+$'")"
[[ "$invalid_history" == 0 ]] || fail "histórico Flyway contém migrations inválidas ou não comprovadas"

# Exact versions alone are insufficient: a divergent SQL migration can have
# the same version number. Compare all recorded checksums to versioned SQL.
docker exec "$CONTAINER_NAME" psql -X --host "$PGHOST_CHECK" --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" --set ON_ERROR_STOP=1 --command "select version, checksum from flyway_schema_history where success order by version::integer" |
  python3 "$SCRIPT_DIR/verify-flyway-checksums.py" "$PROJECT_ROOT/backend/src/main/resources/db/migration" "$EXPECTED_SCHEMA_VERSION" ||
  fail "checksums Flyway não correspondem ao código versionado"


expected_tables=(
  classrooms students enrollments class_sessions score_events activities activity_steps
  session_events session_timers buzzer_rounds word_cloud_rounds poll_rounds
  enrollment_device_claims quiz_rounds quiz_participant_answers activity_submissions
  submission_items submission_assessments activity_rubric_criteria assessment_criteria
  ai_assessment_suggestions ai_assessment_criterion_suggestions submission_process_events
  activity_provider_links submission_provider_links integration_connections
  external_classroom_links external_student_links external_activity_links
  external_submission_links sync_executions sync_items sync_checkpoints
  journeys journey_stages journey_stage_progress learning_resources journey_sections
  journey_redemption_codes student_journey_access student_journey_stage_progress
  student_achievements learning_resource_tags
)

for table in "${expected_tables[@]}"; do
  exists="$(docker exec "$CONTAINER_NAME"     psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE"     --command "select to_regclass('public.$table') is not null")"
  [[ "$exists" == "t" ]] || fail "tabela obrigatória ausente após restore: $table"
done

if (( EXPECTED_SCHEMA_VERSION >= 48 )); then
  v09_tables=(
    learning_targets interaction_definitions interaction_options interaction_runs
    interaction_responses interaction_evaluations learning_evidence
    quiz_interaction_shadow_links poll_interaction_shadow_links
    word_cloud_interaction_shadow_links interaction_shadow_observations
  )
  for table in "${v09_tables[@]}"; do
    exists="$(docker exec "$CONTAINER_NAME" \
      psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" \
      --command "select to_regclass('public.$table') is not null")"
    [[ "$exists" == "t" ]] || fail "tabela v0.9 obrigatória ausente após restore: $table"
  done
fi

if (( EXPECTED_SCHEMA_VERSION >= 55 )); then
  v010_tables=(
    learning_intervention_cycles draw_session_settings draw_attempts
    draw_attempt_score_links learning_error_clinic_notes
    arena_session_resource_placements learner_confidence
  )
  for table in "${v010_tables[@]}"; do
    exists="$(docker exec "$CONTAINER_NAME" \
      psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" \
      --command "select to_regclass('public.$table') is not null")"
    [[ "$exists" == "t" ]] || fail "tabela v0.10 obrigatória ausente após restore: $table"
  done
  # Latest schema includes intervention strategy, reversal audit, and
  # self-perception. A checksum alone cannot prove these schema invariants.
  required_columns="$(docker exec "$CONTAINER_NAME" \
    psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" \
    --command "select count(*) from information_schema.columns where table_schema='public' and \
      (table_name='learning_intervention_cycles' and column_name='intervention_type' or \
       table_name='score_events' and column_name='reversal_request_id' or \
       table_name='learner_confidence' and column_name='level')")"
  [[ "$required_columns" -eq 3 ]] || fail "restore v0.10 não preserva colunas obrigatórias de intervenção, reversão XP e confiança"
fi

if (( EXPECTED_SCHEMA_VERSION >= 56 )); then
  idempotency_column="$(docker exec "$CONTAINER_NAME" \
    psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" \
    --command "select count(*) from information_schema.columns where table_schema='public' and table_name='score_events' and column_name='create_request_id'")"
  [[ "$idempotency_column" -eq 1 ]] || fail "restore V56 perdeu a chave de idempotência de XP"
fi

if (( EXPECTED_SCHEMA_VERSION >= 57 )); then
  # v0.11 public projection: immutable snapshot plus at most one ACTIVE
  # publication per session. Losing the partial index reopens double publish.
  publication_contract="$(docker exec "$CONTAINER_NAME" \
    psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" \
    --command "select (to_regclass('public.arena_material_publications') is not null)::int + \
      (select count(*) from pg_indexes where schemaname='public' and tablename='arena_material_publications' \
        and indexname='uq_arena_material_active_session')")"
  [[ "$publication_contract" -eq 2 ]] || fail "restore V57 perdeu publicações do projetor ou a unicidade da apresentação ativa"
fi

if (( EXPECTED_SCHEMA_VERSION >= 58 )); then
  section_commands="$(docker exec "$CONTAINER_NAME" \
    psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" \
    --command "select to_regclass('public.arena_material_section_commands') is not null")"
  [[ "$section_commands" == "t" ]] || fail "restore V58 perdeu os comandos idempotentes de seção"
fi
if (( EXPECTED_SCHEMA_VERSION >= 59 )); then
  teacher_preferences="$(docker exec "$CONTAINER_NAME" \
    psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" \
    --command "select to_regclass('public.teacher_preferences') is not null")"
  [[ "$teacher_preferences" == "t" ]] || fail "restore V59 perdeu as preferências do professor"
fi
if (( EXPECTED_SCHEMA_VERSION >= 60 )); then
  anonymized_column="$(docker exec "$CONTAINER_NAME" \
    psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" \
    --command "select count(*) from information_schema.columns where table_name = 'students' and column_name = 'anonymized_at'")"
  [[ "$anonymized_column" -eq 1 ]] || fail "restore V60 perdeu a marca de aluno anonimizado"
fi
if (( EXPECTED_SCHEMA_VERSION >= 61 )); then
  copy_columns="$(docker exec "$CONTAINER_NAME" \
    psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" \
    --command "select count(*) from information_schema.columns where table_schema='public' and column_name='copy_protected' and table_name in ('journeys','learning_resources')")"
  [[ "$copy_columns" -eq 2 ]] || fail "restore V61 perdeu a proteção contra cópia de Jornadas e materiais"
fi

if (( EXPECTED_SCHEMA_VERSION >= 67 )); then
  overwrite_snapshot_contract="$(docker exec "$CONTAINER_NAME" \
    psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" \
    --command "select (to_regclass('public.journey_overwrite_snapshots') is not null)::int + \
      (select count(*) from pg_indexes where schemaname='public' \
        and tablename='journey_overwrite_snapshots' \
        and indexname='idx_journey_overwrite_snapshots_history')")"
  [[ "$overwrite_snapshot_contract" -eq 2 ]] || \
    fail "restore V67 perdeu tabela ou índice histórico de snapshots de Jornada"

  overwrite_snapshot_columns="$(docker exec "$CONTAINER_NAME" \
    psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" \
    --command "select count(*) from information_schema.columns where table_schema='public' \
      and table_name='journey_overwrite_snapshots' and column_name in \
      ('snapshot','previous_stage_count','enrollment_progress_count','redeemed_progress_count')")"
  [[ "$overwrite_snapshot_columns" -eq 4 ]] || \
    fail "restore V67 perdeu as colunas de conteúdo e progresso da Jornada"
fi
# v0.14 persistence contracts. Names are scoped to their tables, not merely
# a global constraint-name count; all constraints must be validated.
if (( EXPECTED_SCHEMA_VERSION >= 89 )); then
  availability_contract="$(docker exec "$CONTAINER_NAME" psql -X --host "$PGHOST_CHECK" -tA -U "$CHECK_USER" -d "$CHECK_DATABASE" -v ON_ERROR_STOP=1 -c "select count(*) from pg_constraint where conrelid=to_regclass('public.activity_availability') and convalidated and conname in ('activity_availability_pkey','activity_availability_activity_id_key','activity_availability_activity_id_fkey','ck_activity_availability_dates','ck_activity_availability_revoked_by')")"
  [[ "$availability_contract" == 5 ]] || fail "restore V89 perdeu contrato de disponibilização de atividades"
fi
if (( EXPECTED_SCHEMA_VERSION >= 90 )); then
  credential_contract="$(docker exec "$CONTAINER_NAME" psql -X --host "$PGHOST_CHECK" -tA -U "$CHECK_USER" -d "$CHECK_DATABASE" -v ON_ERROR_STOP=1 -c "select (select count(*) from information_schema.columns where table_schema='public' and table_name='session_participants' and column_name='access_identity_id' and data_type='uuid') + (select count(*) from pg_constraint where conrelid='public.session_participants'::regclass and convalidated and conname='ck_participant_access_identity')")"
  [[ "$credential_contract" == 2 ]] || fail "restore V90 perdeu proveniência de credenciais"
fi
if (( EXPECTED_SCHEMA_VERSION >= 91 )); then
  teams_contract="$(docker exec "$CONTAINER_NAME" psql -X --host "$PGHOST_CHECK" -tA -U "$CHECK_USER" -d "$CHECK_DATABASE" -v ON_ERROR_STOP=1 -c "select (to_regclass('public.session_teams') is not null)::int + (to_regclass('public.session_team_members') is not null)::int + (select count(*) from information_schema.columns where table_schema='public' and table_name='score_events' and column_name='team_id' and data_type='uuid') + (select count(*) from pg_index i join pg_class c on c.oid=i.indexrelid where i.indrelid=to_regclass('public.session_teams') and i.indisvalid and i.indisunique and i.indpred is not null and c.relname in ('uk_session_team_name_active','uk_session_team_identity_active'))")"
  [[ "$teams_contract" == 5 ]] || fail "restore V91 perdeu contrato de equipes e XP"
fi
if (( EXPECTED_SCHEMA_VERSION >= 92 )); then
  scope_contract="$(docker exec "$CONTAINER_NAME" psql -X --host "$PGHOST_CHECK" -tA -U "$CHECK_USER" -d "$CHECK_DATABASE" -v ON_ERROR_STOP=1 -c "select count(*) from pg_constraint where convalidated and ((conrelid='public.session_teams'::regclass and conname='uk_session_team_scope' and contype='u') or (conrelid='public.session_participants'::regclass and conname='uk_session_participant_scope' and contype='u') or (conrelid='public.session_team_members'::regclass and conname in ('fk_team_member_team_scope','fk_team_member_participant_scope') and contype='f') or (conrelid='public.score_events'::regclass and ((conname='ck_score_team_requires_session' and contype='c') or (conname='fk_score_team_scope' and contype='f'))))")"
  [[ "$scope_contract" == 6 ]] || fail "restore V92 perdeu restrições de escopo de equipes"
  invalid_scope="$(docker exec "$CONTAINER_NAME" psql -X --host "$PGHOST_CHECK" -tA -U "$CHECK_USER" -d "$CHECK_DATABASE" -v ON_ERROR_STOP=1 -c "select (select count(*) from session_team_members m left join session_teams t on t.id=m.team_id and t.session_id=m.session_id left join session_participants p on p.id=m.participant_id and p.session_id=m.session_id where t.id is null or p.id is null) + (select count(*) from score_events e left join session_teams t on t.id=e.team_id and t.session_id=e.session_id where e.team_id is not null and t.id is null)")"
  [[ "$invalid_scope" == 0 ]] || fail "restore V92 contém vínculos de equipe fora da sessão"
fi

if (( EXPECTED_SCHEMA_VERSION >= 84 )); then
  grading_contract="$(docker exec "$CONTAINER_NAME" psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" --command "select (to_regclass('public.objective_key_revisions') is not null)::int + (to_regclass('public.objective_score_revisions') is not null)::int + (select count(*) from information_schema.columns where table_schema='public' and (table_name='activity_questions' and column_name in ('key_revision','individually_annulled') or table_name='quiz_rounds' and column_name='answer_key_snapshot' or table_name='submission_assessments' and column_name='score_revised_at'))")"
  [[ "$grading_contract" -eq 6 ]] || fail "restore V84 perdeu contrato de revisão objetiva"
  invalid_grading="$(docker exec "$CONTAINER_NAME" psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" --command "select (select count(*) from objective_key_revisions r join activity_questions q on q.id=r.question_id where r.activity_id<>q.activity_id or r.revision>q.key_revision or r.affected<>(select count(*) from objective_score_revisions s where s.revision_id=r.id)) + (select count(*) from objective_score_revisions c join objective_key_revisions r on r.id=c.revision_id join activity_submissions s on s.id=c.submission_id where s.activity_id<>r.activity_id) + (select count(*) from activity_questions q where q.key_revision<>(select coalesce(max(r.revision),0) from objective_key_revisions r where r.question_id=q.id))")"
  [[ "$invalid_grading" -eq 0 ]] || fail "restore V84 contém histórico de revisão inconsistente"
fi
if (( EXPECTED_SCHEMA_VERSION >= 83 )); then
  assessment_contract="$(docker exec "$CONTAINER_NAME" psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" --command "select (select count(*) from information_schema.columns where table_schema='public' and table_name='assessment_criteria' and column_name in ('question_id','automatic')) + (select count(*) from pg_constraint where conname in ('ck_assessment_criterion_automatic_question','assessment_criteria_question_id_fkey') and convalidated) + (select count(*) from pg_indexes where schemaname='public' and indexname='uk_assessment_criterion_question')")"
  [[ "$assessment_contract" -eq 5 ]] || fail "restore V83 perdeu contrato de critérios por questão"
  invalid_assessment="$(docker exec "$CONTAINER_NAME" psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" --command "select count(*) from assessment_criteria c join submission_assessments a on a.id=c.assessment_id join activity_submissions s on s.id=a.submission_id left join activity_questions q on q.id=c.question_id where (c.question_id is not null and (q.id is null or q.activity_id<>s.activity_id)) or (c.automatic and (c.awarded_points is null or q.type not in ('MULTIPLE_CHOICE','TRUE_FALSE')))")"
  [[ "$invalid_assessment" -eq 0 ]] || fail "restore V83 possui critérios inconsistentes"
fi
if (( EXPECTED_SCHEMA_VERSION >= 82 )); then
  projection_contract="$(docker exec "$CONTAINER_NAME" psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" --command "select (to_regclass('public.arena_publication_interactive_bindings') is not null)::int + (select count(*) from pg_trigger where tgname in ('arena_publication_interactive_binding_guard','arena_publication_interactive_seal_guard','arena_publication_interactive_complete') and tgenabled='O') + (select count(*) from information_schema.columns where table_schema='public' and table_name='arena_material_publications' and column_name in ('interactive_count','interactive_sealed'))")"
  [[ "$projection_contract" -eq 6 ]] || fail "restore V82 perdeu vínculos ou proteções da projeção"
  invalid_projection="$(docker exec "$CONTAINER_NAME" psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" --command "select count(*) from arena_material_publications p where not p.interactive_sealed or p.interactive_count<>(select count(*) from arena_publication_interactive_bindings b where b.publication_id=p.id)")"
  [[ "$invalid_projection" -eq 0 ]] || fail "restore V82 contém publicação interativa incompleta"
  orphan_projection="$(docker exec "$CONTAINER_NAME" psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" --command "select count(*) from arena_publication_interactive_bindings b left join arena_material_publications p on p.id=b.publication_id left join interactive_resource_revisions r on r.resource_id=b.resource_id and r.revision=b.revision where p.id is null or r.resource_id is null or b.position>=p.interactive_count")"
  [[ "$orphan_projection" -eq 0 ]] || fail "restore V82 contém referência inválida"
fi
if (( EXPECTED_SCHEMA_VERSION >= 81 )); then
  shared_contract="$(docker exec "$CONTAINER_NAME" psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" --command "select (to_regclass('public.snapshot_interactive_bindings') is not null)::int + (select count(*) from pg_trigger where tgname='snapshot_interactive_binding_guard' and tgenabled='O')")"
  [[ "$shared_contract" -eq 2 ]] || fail "restore V81 perdeu vínculos ou proteção do snapshot"
fi
if (( EXPECTED_SCHEMA_VERSION >= 80 )); then
  library_contract="$(docker exec "$CONTAINER_NAME" psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" --command "select (to_regclass('public.library_interactive_bindings') is not null)::int + (select count(*) from pg_trigger where tgname in ('library_interactive_body_guard','library_interactive_placement_guard') and tgenabled='O')")"
  [[ "$library_contract" -eq 3 ]] || fail "restore V80 perdeu vínculos da Biblioteca ou proteções"
fi
if (( EXPECTED_SCHEMA_VERSION >= 78 )); then
  composition_contract="$(docker exec "$CONTAINER_NAME" psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" --command "select (to_regclass('public.journey_interactive_bindings') is not null)::int + (select count(*) from pg_trigger where tgname in ('interactive_draft_publication_guard','interactive_stage_snapshot_guard','interactive_binding_draft_guard') and tgenabled='O')")"
  [[ "$composition_contract" -eq 4 ]] || fail "restore V78 perdeu vínculos ou proteções"
  if (( EXPECTED_SCHEMA_VERSION == 78 )); then
    published_bindings="$(docker exec "$CONTAINER_NAME" psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" --command "select count(*) from journey_interactive_bindings b join journey_stages s on s.id=b.stage_id join journeys j on j.id=s.journey_id where j.status='PUBLISHED'")"
    [[ "$published_bindings" -eq 0 ]] || fail "restore V78 contém publicação interativa prematura"
  else
    publication_contract="$(docker exec "$CONTAINER_NAME" psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" --command "select (select count(*) from information_schema.columns where table_schema='public' and table_name='journeys' and column_name='interactive_publication_version') + (select count(*) from pg_trigger where tgname='interactive_binding_delete_guard' and tgenabled='O')")"
    [[ "$publication_contract" -eq 2 ]] || fail "restore V79 perdeu contrato de publicação"
    invalid_publications="$(docker exec "$CONTAINER_NAME" psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" --command "select count(*) from journeys j where j.status='PUBLISHED' and exists (select 1 from journey_interactive_bindings b join journey_stages s on s.id=b.stage_id where s.journey_id=j.id) and j.interactive_publication_version<>1")"
    [[ "$invalid_publications" -eq 0 ]] || fail "restore V79 contém publicação sem contrato"
  fi
fi
if (( EXPECTED_SCHEMA_VERSION >= 77 )); then
  interactive_contract="$(docker exec "$CONTAINER_NAME" psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" --command "select (to_regclass('public.interactive_resources') is not null)::int + (to_regclass('public.interactive_resource_revisions') is not null)::int + (select count(*) from pg_trigger where tgname='interactive_revision_immutable' and tgenabled='O')")"
  [[ "$interactive_contract" -eq 3 ]] || fail "restore V77 perdeu tabelas ou imutabilidade das revisões"
  invalid_revisions="$(docker exec "$CONTAINER_NAME" psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" --command "select count(*) from interactive_resource_revisions where sha256 <> encode(sha256(convert_to(document_json,'UTF8')),'hex') or size_bytes <> octet_length(document_json)")"
  [[ "$invalid_revisions" -eq 0 ]] || fail "restore V77 possui revisão interativa corrompida"
fi
if (( EXPECTED_SCHEMA_VERSION >= 76 )); then
  # v0.13.0 (ADR-0081): media metadata. File presence/hash is verified against the media
  # manifest by the media backup step (docs/v0.13.0/OPERATIONS.md); the dump alone is not a full backup.
  media_table="$(docker exec "$CONTAINER_NAME" psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" --command "select to_regclass('public.content_assets') is not null")"
  [[ "$media_table" == "t" ]] || fail "restore V76 perdeu os metadados de mídia (content_assets)"
fi
if (( EXPECTED_SCHEMA_VERSION >= 73 )); then
  library_tables="$(docker exec "$CONTAINER_NAME" psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" --command "select count(*) from information_schema.tables where table_schema='public' and table_name in ('learning_resource_snapshots','library_share_links','student_library_items')")"
  [[ "$library_tables" -eq 3 ]] || fail "restore V73 perdeu snapshots, links ou itens da Minha Biblioteca"
fi
if (( EXPECTED_SCHEMA_VERSION >= 72 )); then
  join_tables="$(docker exec "$CONTAINER_NAME" psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" --command "select count(*) from information_schema.tables where table_schema='public' and table_name in ('classroom_join_links','classroom_join_requests')")"
  [[ "$join_tables" -eq 2 ]] || fail "restore V72 perdeu links/pedidos de ingresso"
fi
if (( EXPECTED_SCHEMA_VERSION >= 71 )); then
  claim_scope="$(docker exec "$CONTAINER_NAME" psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE" --command "select count(*) from information_schema.columns where table_schema='public' and table_name='enrollment_device_claims' and column_name='scope'")"
  [[ "$claim_scope" -eq 1 ]] || fail "restore V71 perdeu o escopo dos device claims"
fi
if (( EXPECTED_SCHEMA_VERSION >= 70 )); then
  self_enrollment_column="$(docker exec "$CONTAINER_NAME" psql --tuples-only --no-align     --username "$CHECK_USER" --dbname "$CHECK_DATABASE"     --command "select count(*) from information_schema.columns where table_schema='public' and table_name='classrooms' and column_name='self_enrollment_enabled'")"
  [[ "$self_enrollment_column" -eq 1 ]] || fail "restore V70 perdeu política self_enrollment_enabled"
fi

if (( EXPECTED_SCHEMA_VERSION >= 69 )); then
  offline_allowed="$(docker exec "$CONTAINER_NAME" psql --tuples-only --no-align     --username "$CHECK_USER" --dbname "$CHECK_DATABASE"     --command "select count(*) from information_schema.columns where table_schema='public' and table_name='journeys' and column_name='offline_allowed'")"
  [[ "$offline_allowed" -eq 1 ]] || fail "restore V69 perdeu política offline_allowed"
fi

if (( EXPECTED_SCHEMA_VERSION >= 68 )); then
  for identity_table in student_accounts student_account_identities student_enrollment_invites; do
    identity_exists="$(docker exec "$CONTAINER_NAME" psql --tuples-only --no-align       --username "$CHECK_USER" --dbname "$CHECK_DATABASE"       --command "select to_regclass('public.$identity_table') is not null")"
    [[ "$identity_exists" == "t" ]] || fail "restore V68 perdeu $identity_table"
  done
fi

semantic_columns="$(docker exec "$CONTAINER_NAME"   psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE"   --command "select count(*) from information_schema.columns where table_schema='public' and table_name='learning_resources' and column_name in ('library_visible','revision','archived_at','subject','language','content_sha256','outline_json','outline_parser_version')")"
[[ "$semantic_columns" -eq 8 ]] || fail "LearningResource não contém o contrato completo da Biblioteca semântica"

snapshot_columns="$(docker exec "$CONTAINER_NAME"   psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE"   --command "select count(*) from information_schema.columns where table_schema='public' and table_name='journey_stages' and column_name in ('resource_snapshot_body','resource_snapshot_format','resource_snapshot_source_url','resource_snapshot_source_label','resource_snapshot_revision')")"
[[ "$snapshot_columns" -eq 5 ]] || fail "JourneyStage não contém o contrato completo de snapshot"

study_access="$(docker exec "$CONTAINER_NAME"   psql --tuples-only --no-align --username "$CHECK_USER" --dbname "$CHECK_DATABASE"   --command "select count(*) from information_schema.columns where table_schema='public' and table_name='classrooms' and column_name='student_study_access_enabled'")"
[[ "$study_access" -eq 1 ]] || fail "controle de visibilidade do workspace estudantil ausente"

printf 'Backup restaurado e validado em PostgreSQL 17 até Flyway V%s: %s\n' "$EXPECTED_SCHEMA_VERSION" "$backup_file"
