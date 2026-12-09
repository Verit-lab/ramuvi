#!/usr/bin/env bash

set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
RELEASE_VERSION="${ARENA_RELEASE_VERSION:-}"
MODE="${1:-}"
CI_RUN_URL=""
BACKUP_FILE=""
MEDIA_BACKUP_FILE=""
ATTESTATION_FILE=""

fail() {
  printf 'ERRO: %s\n' "$*" >&2
  exit 1
}

usage() {
  cat <<'EOF'
Uso:
  scripts/release/release-gate.sh local
  scripts/release/release-gate.sh final --ci-run-url URL --backup ARQUIVO [--media-backup ARQUIVO.tar] [--attestation ACEITE.json]

local  Executa todos os gates técnicos locais e gera evidência ignorada pelo Git.
final  Exige main limpa/sincronizada, licença, CI verde no mesmo SHA e backup
       restaurável; depois repete os gates locais. Não cria tag nem release.
       A partir da v0.11 (V57+) exige também --attestation: cópia PRIVADA
       do aceite da versão (0.11.1 ou 0.12.0) com GO, evidências por gate
       e CI no SHA exato. A v0.12 exige V68 e controles OIDC/HTTPS.
       A v0.14 exige V92, backup pré-upgrade V86 com mídia e seis gates adicionais.
EOF
}

case "$MODE" in
  local|final)
    shift
    ;;
  -h|--help|"")
    usage
    exit 0
    ;;
  *)
    fail "modo inválido: $MODE"
    ;;
esac

while (($#)); do
  case "$1" in
    --ci-run-url)
      (($# >= 2)) || fail "--ci-run-url exige uma URL"
      CI_RUN_URL="$2"
      shift
      ;;
    --backup)
      (($# >= 2)) || fail "--backup exige um arquivo"
      BACKUP_FILE="$2"
      shift
      ;;
    --media-backup)
      (($# >= 2)) || fail "--media-backup exige um arquivo"
      MEDIA_BACKUP_FILE="$2"
      shift
      ;;
    --attestation)
      (($# >= 2)) || fail "--attestation exige um arquivo"
      ATTESTATION_FILE="$2"
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      fail "argumento desconhecido: $1"
      ;;
  esac
  shift
done

cd "$PROJECT_ROOT"

if [[ -z "$RELEASE_VERSION" ]]; then
  RELEASE_VERSION="$({
    awk '
      /<artifactId>ramuvi-api<\/artifactId>/ { artifact = 1; next }
      artifact && /<version>/ {
        line = $0
        sub(/^.*<version>/, "", line)
        sub(/<\/version>.*$/, "", line)
        print line
        exit
      }
    ' backend/pom.xml
  })"
fi
[[ -n "$RELEASE_VERSION" ]] || fail "não foi possível determinar a versão do release"

mkdir -p release-evidence
evidence_file="release-evidence/v${RELEASE_VERSION}-${MODE}-$(date -u +%Y%m%dT%H%M%SZ).log"
exec > >(tee "$evidence_file") 2>&1

printf 'Ramuvi — gate %s da versão %s\n' "$MODE" "$RELEASE_VERSION"
printf 'Início UTC: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)"

for command_name in git java mvn node npm docker python3; do
  command -v "$command_name" >/dev/null 2>&1 || fail "$command_name não encontrado"
done
docker compose version >/dev/null 2>&1 || fail "Docker Compose não disponível"
docker info >/dev/null 2>&1 || fail "daemon Docker indisponível"

java_line="$(java -version 2>&1 | head -n 1)"
node_line="$(node --version)"
[[ "$java_line" == *'"21.'* ]] || fail "Java 21 é obrigatório; encontrado: $java_line"
[[ "$node_line" == v22.* ]] || fail "Node.js 22 é obrigatório; encontrado: $node_line"

"$SCRIPT_DIR/check-metadata.sh"
# v0.14 uses the registered exact V92 contract and the expanded fail-closed
# attestation. This enables validation, not automatic approval or deployment.
# v0.12.7 (ADR-0079): V74/V75 used to fall into the V73 branch below, so a V75
# candidate was validated against schema 73. Heads registered in the lineage
# are checked by their own contract and exact schema head.
if [[ "$RELEASE_VERSION" == "0.14.0" ]]; then
  "$SCRIPT_DIR/verify-v0.14.0-contract.sh"
  expected_schema_version=92
elif [[ -f backend/src/main/resources/db/migration/V86__word_cloud_response_capacity.sql ]]; then
  case "$RELEASE_VERSION" in
    0.13.6) "$SCRIPT_DIR/verify-v0.13.6-contract.sh" ;;
    0.13.7) "$SCRIPT_DIR/verify-v0.13.7-contract.sh" ;;
    *) fail "schema V86 exige artefatos 0.13.6 ou 0.13.7" ;;
  esac
  expected_schema_version=86
elif [[ -f backend/src/main/resources/db/migration/V84__objective_answer_key_revisions.sql ]]; then
  [[ "$RELEASE_VERSION" == "0.13.5" ]] || fail "schema V84 exige artefatos 0.13.5"
  "$SCRIPT_DIR/verify-v0.13.5-contract.sh"
  expected_schema_version=84
elif [[ -f backend/src/main/resources/db/migration/V83__question_based_assessment_criteria.sql ]]; then
  [[ "$RELEASE_VERSION" == "0.13.4" ]] || fail "schema V83 exige artefatos 0.13.4"
  "$SCRIPT_DIR/verify-v0.13.4-contract.sh"
  expected_schema_version=83
elif [[ -f backend/src/main/resources/db/migration/V82__arena_publication_interactive_bindings.sql ]]; then
  [[ "$RELEASE_VERSION" == "0.13.4" ]] || fail "schema V82 exige artefatos 0.13.4"
  "$SCRIPT_DIR/verify-v0.13.4-contract.sh"
  expected_schema_version=82
elif [[ -f backend/src/main/resources/db/migration/V81__shared_interactive_snapshots.sql ]]; then
  [[ "$RELEASE_VERSION" == "0.13.4" ]] || fail "schema V81 exige artefatos 0.13.4"
  "$SCRIPT_DIR/verify-v0.13.4-contract.sh"
  expected_schema_version=81
elif [[ -f backend/src/main/resources/db/migration/V80__library_interactive_bindings.sql ]]; then
  [[ "$RELEASE_VERSION" == "0.13.4" ]] || fail "schema V80 exige artefatos 0.13.4"
  "$SCRIPT_DIR/verify-v0.13.4-contract.sh"
  expected_schema_version=80
elif [[ -f backend/src/main/resources/db/migration/V79__interactive_journey_publication.sql ]]; then
  [[ "$RELEASE_VERSION" == "0.13.4" ]] || fail "schema V79 exige artefatos 0.13.4"
  "$SCRIPT_DIR/verify-v0.13.4-contract.sh"
  expected_schema_version=79
elif [[ -f backend/src/main/resources/db/migration/V78__journey_interactive_bindings.sql ]]; then
  [[ "$RELEASE_VERSION" == "0.13.4" ]] || fail "schema V78 exige artefatos 0.13.4"
  "$SCRIPT_DIR/verify-v0.13.4-contract.sh"
  expected_schema_version=78
elif [[ -f backend/src/main/resources/db/migration/V76__content_assets.sql ]]; then
  # v0.13.0 (ADR-0081): media metadata; the contract runs the full chain as heir.
  # v0.13.1 shares head V76: the artifact version (not the schema) selects the contract.
  case "$RELEASE_VERSION" in
    0.13.0) "$SCRIPT_DIR/verify-v0.13.0-contract.sh" ;;
    0.13.1) "$SCRIPT_DIR/verify-v0.13.1-contract.sh" ;;
    0.13.2) "$SCRIPT_DIR/verify-v0.13.2-contract.sh" ;;
    0.13.3) "$SCRIPT_DIR/verify-v0.13.3-contract.sh" ;;
    *) fail "schema V76 exige artefatos 0.13.0, 0.13.1, 0.13.2 ou 0.13.3 (contrato registrado em release-lineage.sh)" ;;
  esac
  expected_schema_version=76
elif [[ -f backend/src/main/resources/db/migration/V75__classroom_join_link_recoverable_secret.sql ]]; then
  [[ "$RELEASE_VERSION" == "0.12.7" ]] ||
    fail "schema V75 exige artefatos 0.12.7 (contrato registrado em release-lineage.sh)"
  "$SCRIPT_DIR/verify-v0.12.7-contract.sh"
  expected_schema_version=75
elif [[ -f backend/src/main/resources/db/migration/V73__library_snapshots_shares_personal_library.sql ]]; then
  if [[ "$RELEASE_VERSION" == "0.12.3" ]]; then
    "$SCRIPT_DIR/verify-v0.12.3-contract.sh"
  else
    "$SCRIPT_DIR/verify-v0.12.2-contract.sh"
  fi
  expected_schema_version=73
elif [[ -f backend/src/main/resources/db/migration/V72__classroom_join_links_and_requests.sql ]]; then
  "$SCRIPT_DIR/verify-v0.12.1-contract.sh"
  expected_schema_version=72
elif [[ -f backend/src/main/resources/db/migration/V70__classroom_self_enrollment.sql ]]; then
  "$SCRIPT_DIR/verify-v0.12.1-contract.sh"
  expected_schema_version=70
elif [[ -f backend/src/main/resources/db/migration/V69__journey_offline_availability.sql ]]; then
  "$SCRIPT_DIR/verify-v0.12.1-contract.sh"
  expected_schema_version=69
elif [[ -f backend/src/main/resources/db/migration/V68__student_account_foundation.sql ]]; then
  "$SCRIPT_DIR/verify-v0.12-contract.sh"
  expected_schema_version=68
elif [[ -f backend/src/main/resources/db/migration/V67__journey_overwrite_snapshots.sql ]]; then
  "$SCRIPT_DIR/verify-v0.11-contract.sh"
  expected_schema_version=67
elif [[ -f backend/src/main/resources/db/migration/V66__journey_gradual_release.sql ]]; then
  "$SCRIPT_DIR/verify-v0.11-contract.sh"
  expected_schema_version=66
elif [[ -f backend/src/main/resources/db/migration/V61__content_copy_protection.sql ]]; then
  "$SCRIPT_DIR/verify-v0.11-contract.sh"
  expected_schema_version=61
elif [[ -f backend/src/main/resources/db/migration/V60__student_anonymization.sql ]]; then
  "$SCRIPT_DIR/verify-v0.11-contract.sh"
  expected_schema_version=60
elif [[ -f backend/src/main/resources/db/migration/V59__teacher_preferences.sql ]]; then
  "$SCRIPT_DIR/verify-v0.11-contract.sh"
  expected_schema_version=59
elif [[ -f backend/src/main/resources/db/migration/V58__arena_material_section_commands.sql ]]; then
  "$SCRIPT_DIR/verify-v0.11-contract.sh"
  expected_schema_version=58
elif [[ -f backend/src/main/resources/db/migration/V57__arena_material_publications.sql ]]; then
  "$SCRIPT_DIR/verify-v0.11-contract.sh"
  expected_schema_version=57
elif [[ -f backend/src/main/resources/db/migration/V56__manual_score_create_idempotency.sql ]]; then
  "$SCRIPT_DIR/verify-v0.10-contract.sh"
  expected_schema_version=56
elif [[ -f backend/src/main/resources/db/migration/V55__learner_confidence_opt_in.sql ]]; then
  "$SCRIPT_DIR/verify-v0.10-contract.sh"
  expected_schema_version=55
elif [[ -f backend/src/main/resources/db/migration/V48__learning_core_release_gate.sql ]]; then
  "$SCRIPT_DIR/verify-v0.9-contract.sh"
  expected_schema_version=48
else
  "$SCRIPT_DIR/verify-v0.8-contract.sh"
  expected_schema_version=38
fi
git diff --check || fail "git diff --check falhou"

head_sha="$(git rev-parse HEAD)"
branch="$(git branch --show-current)"
printf 'Commit: %s\n' "$head_sha"
printf 'Branch: %s\n' "$branch"
printf 'Java: %s\n' "$java_line"
printf 'Node.js: %s\n' "$node_line"

if [[ "$MODE" == "final" ]]; then
  if [[ "$expected_schema_version" -eq 92 ]]; then
    [[ "$RELEASE_VERSION" == "0.14.0" ]] || fail "o gate final V92 exige versão 0.14.0"
  elif [[ "$expected_schema_version" -eq 86 ]]; then
    [[ "$RELEASE_VERSION" == "0.13.6" || "$RELEASE_VERSION" == "0.13.7" ]] || fail "o gate final V86 exige versão 0.13.6 ou 0.13.7"
  elif [[ "$expected_schema_version" -eq 84 ]]; then
    [[ "$RELEASE_VERSION" == "0.13.5" ]] || fail "o gate final V84 exige versão 0.13.5"
  elif [[ "$expected_schema_version" -ge 77 ]]; then
    [[ "$RELEASE_VERSION" == "0.13.4" ]] || fail "o gate final V83 exige versão 0.13.4"
  elif [[ "$expected_schema_version" -ge 76 ]]; then
    [[ "$RELEASE_VERSION" == "0.13.0" || "$RELEASE_VERSION" == "0.13.1" || "$RELEASE_VERSION" == "0.13.2" || "$RELEASE_VERSION" == "0.13.3" ]] ||
      fail "o gate final V76 exige versão estável 0.13.0, 0.13.1, 0.13.2 ou 0.13.3; candidata $RELEASE_VERSION não pode ser publicada"
  elif [[ "$expected_schema_version" -ge 75 ]]; then
    [[ "$RELEASE_VERSION" == "0.12.7" ]] ||
      fail "o gate final V75 exige versão estável 0.12.7; candidata $RELEASE_VERSION não pode ser publicada"
  elif [[ "$expected_schema_version" -ge 73 ]]; then
    [[ "$RELEASE_VERSION" == "0.12.2" || "$RELEASE_VERSION" == "0.12.3" ]] ||
      fail "o gate final V73 exige versão estável 0.12.2 ou 0.12.3; candidata $RELEASE_VERSION não pode ser publicada"
  elif [[ "$expected_schema_version" -ge 69 ]]; then
    [[ "$RELEASE_VERSION" == "0.12.1" ]] ||
      fail "o gate final V69 exige versão estável 0.12.1; candidata $RELEASE_VERSION não pode ser publicada"
  elif [[ "$expected_schema_version" -ge 68 ]]; then
    [[ "$RELEASE_VERSION" == "0.12.0" ]] ||
      fail "o gate final V68 exige versão estável 0.12.0; candidata $RELEASE_VERSION não pode ser publicada"
  elif [[ "$expected_schema_version" -ge 57 ]]; then
    [[ "$RELEASE_VERSION" == "0.11.1" ]] || \
      fail "o gate final v0.11.1 exige versão estável 0.11.1; candidata $RELEASE_VERSION não pode ser publicada"
  elif [[ "$expected_schema_version" -ge 55 && "$RELEASE_VERSION" != "0.10.0" ]]; then
    fail "o gate final v0.10 exige versão estável 0.10.0; candidata $RELEASE_VERSION não pode ser publicada"
  fi
  if [[ "$expected_schema_version" -ge 57 ]]; then
    [[ -n "$ATTESTATION_FILE" ]] || fail "informe --attestation privado com aceite da versão"
    [[ -f "$ATTESTATION_FILE" ]] || fail "aceite não encontrado: $ATTESTATION_FILE"
  fi
  [[ "$branch" == "main" ]] || fail "o gate final deve executar na branch main"
  [[ -z "$(git status --porcelain)" ]] || fail "a árvore de trabalho não está limpa"

  origin_url="$(git remote get-url origin 2>/dev/null)" || fail "remote origin não configurado"
  case "$origin_url" in
    git@github.com:Verit-lab/ramuvi.git|https://github.com/Verit-lab/ramuvi.git|git@github.com:verit-lab/ramuvi.git|https://github.com/verit-lab/ramuvi.git)
      ;;
    *)
      fail "origin não aponta para o repositório canônico: $origin_url"
      ;;
  esac

  git fetch --prune origin main

  upstream="$(git rev-parse --abbrev-ref --symbolic-full-name '@{upstream}' 2>/dev/null)" || \
    fail "main não possui upstream configurado"
  [[ "$head_sha" == "$(git rev-parse "$upstream")" ]] || \
    fail "HEAD diverge de $upstream; sincronize antes da release"

  "$SCRIPT_DIR/check-metadata.sh" --require-license
  [[ -n "$CI_RUN_URL" ]] || fail "informe --ci-run-url"
  [[ -n "$BACKUP_FILE" ]] || fail "informe --backup"
  [[ -f "$BACKUP_FILE" ]] || fail "backup não encontrado: $BACKUP_FILE"
  [[ -f "${BACKUP_FILE}.sha256" ]] || fail "checksum do backup não encontrado: ${BACKUP_FILE}.sha256"

  command -v gh >/dev/null 2>&1 || fail "GitHub CLI não encontrado"
  run_id="${CI_RUN_URL%/}"
  run_id="${run_id##*/}"
  [[ "$run_id" =~ ^[0-9]+$ ]] || fail "não foi possível extrair o ID da execução do CI"

  IFS=$'\t' read -r ci_status ci_conclusion ci_sha verified_ci_url < <(
    gh run view "$run_id" \
      --repo Verit-lab/ramuvi \
      --json status,conclusion,headSha,url \
      --jq '[.status, .conclusion, .headSha, .url] | @tsv'
  )
  [[ "$ci_status" == "completed" && "$ci_conclusion" == "success" ]] || \
    fail "CI não está verde: status=$ci_status conclusion=$ci_conclusion"
  [[ "$ci_sha" == "$head_sha" ]] || \
    fail "CI validou $ci_sha, mas a release aponta para $head_sha"
  printf 'CI validado: %s\n' "$verified_ci_url"

  if [[ "$expected_schema_version" -ge 57 ]]; then
    # Fail-closed operational decision, with v0.12-specific OIDC/V68/HTTPS
    # evidence in addition to the v0.11 physical and authorization gates.
    readiness_args=()
    if [[ "$expected_schema_version" -ge 73 ]]; then
      readiness_args+=(--expected-version "$RELEASE_VERSION")
    elif [[ "$expected_schema_version" -ge 69 ]]; then
      readiness_args+=(--expected-version 0.12.1)
    elif [[ "$expected_schema_version" -ge 68 ]]; then
      readiness_args+=(--expected-version 0.12.0)
    fi
    python3 "$SCRIPT_DIR/v011-readiness.py" \
      --attestation "$ATTESTATION_FILE" \
      --candidate "$head_sha" \
      --ci-run-id "$run_id" "${readiness_args[@]}" || \
      fail "aceite operacional da versão não autoriza a release"
  fi

  # The pre-upgrade production backup can be at V66/V67; the new release
  # migrates its restored copy to V68 only after a separately evidenced rehearsal.
  if [[ "$expected_schema_version" -eq 92 ]]; then
    # First promotion of v0.14: the rollback base is the currently deployed V86.
    # Never mistake a post-migration V92 dump for the pre-upgrade rollback point.
    source_schema_version="${ARENA_SOURCE_SCHEMA_VERSION:-86}"
    [[ "$source_schema_version" == 86 ]] || fail "primeira promoção V92 exige backup pré-upgrade V86"
  else
    source_schema_version="${ARENA_SOURCE_SCHEMA_VERSION:-$expected_schema_version}"
  fi
  if [[ "$expected_schema_version" -eq 92 ]]; then
    : # V86 was enforced above.
  elif [[ "$expected_schema_version" -eq 86 ]]; then
    [[ "$source_schema_version" =~ ^(83|84|85|86)$ ]] || fail "backup V86 deve ter schema de V83 a V86"
  elif [[ "$expected_schema_version" -eq 84 ]]; then
    [[ "$source_schema_version" =~ ^(76|77|78|79|80|81|82|83|84)$ ]] || fail "backup V84 deve ter schema de V76 a V84"
  elif [[ "$expected_schema_version" -ge 77 ]]; then
    [[ "$source_schema_version" =~ ^(76|77|78|79|80|81|82|83)$ ]] || fail "backup V83 deve ter schema de V76 a V83"
  elif [[ "$expected_schema_version" -ge 76 ]]; then
    # Production may still be at V73 (last deployed) up to V76.
    [[ "$source_schema_version" =~ ^(73|74|75|76)$ ]] ||
      fail "backup da v$RELEASE_VERSION deve ter schema entre V73 e V76"
  elif [[ "$expected_schema_version" -ge 75 ]]; then
    [[ "$source_schema_version" =~ ^(73|74|75)$ ]] ||
      fail "backup da v0.12.7 deve ter schema entre V73 e V75"
  elif [[ "$expected_schema_version" -ge 73 ]]; then
    [[ "$source_schema_version" =~ ^(68|69|70|71|72|73)$ ]] ||
      fail "backup da v0.12.2 deve ter schema entre V68 e V73"
  elif [[ "$expected_schema_version" -ge 72 ]]; then
    [[ "$source_schema_version" =~ ^(68|69|70|71|72)$ ]] ||
      fail "backup da v0.12.1 deve ter schema entre V68 e V72"
  elif [[ "$expected_schema_version" -ge 70 ]]; then
    [[ "$source_schema_version" =~ ^(68|69|70)$ ]] ||
      fail "backup da v0.12.1 deve ter schema V68, V69 ou V70"
  elif [[ "$expected_schema_version" -ge 69 ]]; then
    [[ "$source_schema_version" =~ ^(68|69)$ ]] ||
      fail "backup da v0.12.1 deve ter schema V68 ou V69"
  elif [[ "$expected_schema_version" -ge 68 ]]; then
    [[ "$source_schema_version" =~ ^(66|67|68)$ ]] ||
      fail "backup da v0.12 deve ter schema V66, V67 ou V68"
  else
    [[ "$source_schema_version" == "$expected_schema_version" ]] || \
      fail "versão de schema do backup incompatível com a candidata"
  fi
  printf 'Verificando backup pré-implantação no schema V%s.\n' "$source_schema_version"
  BACKUP_REQUIRE_CHECKSUM=1 ARENA_SCHEMA_VERSION="$source_schema_version" \
    "$SCRIPT_DIR/verify-backup.sh" "$BACKUP_FILE"
  # v0.13.0 (ADR-0081): once the source holds media (V76+), a database dump alone is not a backup.
  if [[ "$source_schema_version" -ge 76 ]]; then
    [[ -n "$MEDIA_BACKUP_FILE" ]] || fail "schema V76+ exige --media-backup (scripts/release/backup-media.sh após o dump)"
    "$SCRIPT_DIR/verify-media-backup.sh" "$MEDIA_BACKUP_FILE" --dump "$BACKUP_FILE"
  fi
fi

printf 'Executando gate backend...\n'
(
  cd backend
  mvn -B -ntp verify
)

printf 'Executando gate frontend...\n'
(
  cd frontend
  npm ci
  npm audit --omit=dev --audit-level=high
  npm run lint
  npm run format:check
  npm test
  npm run typecheck
  npm run build
  npx playwright install chromium webkit
)

docker compose config --quiet
POSTGRES_PASSWORD='release-gate-database-password' \
APP_FRONTEND_URL='https://arena.example.test' \
APP_ALLOWED_ORIGIN_PATTERNS='https://arena.example.test' \
APP_TEACHER_USERNAME='professor' \
APP_TEACHER_PASSWORD='release-gate-teacher-password' \
NEXT_PUBLIC_API_URL='https://api.arena.example.test' \
  docker compose -f compose.yaml -f compose.prod.yaml config --quiet

compose_project="arena_release_gate_$$"
export COMPOSE_PROJECT_NAME="$compose_project"
export POSTGRES_DB="arena_dev_release_gate"
export POSTGRES_USER="arena"
export POSTGRES_PASSWORD="release-gate-database-password"
export POSTGRES_PORT="55432"
export BACKEND_PORT="58080"
export FRONTEND_PORT="53000"
export APP_FRONTEND_URL="http://localhost:${FRONTEND_PORT}"
export APP_ALLOWED_ORIGIN_PATTERNS="http://localhost:${FRONTEND_PORT}"
export APP_TEACHER_USERNAME="professor"
export APP_TEACHER_PASSWORD="release-gate-teacher-password"
export NEXT_PUBLIC_API_URL="http://localhost:${BACKEND_PORT}"
export E2E_FRONTEND_URL="http://localhost:${FRONTEND_PORT}"
export E2E_API_URL="http://127.0.0.1:${BACKEND_PORT}"
export E2E_BROWSER_API_URL="http://localhost:${BACKEND_PORT}"
export E2E_TEACHER_USERNAME="$APP_TEACHER_USERNAME"
export E2E_TEACHER_PASSWORD="$APP_TEACHER_PASSWORD"
if [[ "$expected_schema_version" -eq 92 ]]; then
  export RAMUVI_BUILD_SHA="$head_sha"
fi

stack_created=false
cleanup_stack() {
  if $stack_created; then
    docker compose --project-name "$compose_project" down --volumes --remove-orphans >/dev/null 2>&1 || true
  fi
}
trap cleanup_stack EXIT

docker compose --project-name "$compose_project" build backend frontend
stack_created=true
docker compose --project-name "$compose_project" up --detach --wait
[[ "$(docker compose --project-name "$compose_project" exec -T backend id -un)" == "arena" ]] || \
  fail "backend não está executando como usuário arena"
[[ "$(docker compose --project-name "$compose_project" exec -T frontend id -un)" == "arena" ]] || \
  fail "frontend não está executando como usuário arena"

printf 'Validando liveness/readiness do backend...\n'
live_health="$(docker compose --project-name "$compose_project" exec -T backend wget -q -O - http://localhost:8080/api/health/live)"
ready_health="$(docker compose --project-name "$compose_project" exec -T backend wget -q -O - http://localhost:8080/api/health/ready)"
[[ "$live_health" == *'"status":"UP"'* && "$live_health" == *'"check":"liveness"'* ]] || \
  fail "health de liveness inválido: $live_health"
[[ "$ready_health" == *'"status":"UP"'* && "$ready_health" == *'"database":"UP"'* ]] || \
  fail "health de readiness inválido: $ready_health"

if [[ "$expected_schema_version" -eq 92 ]]; then
  python3 -c 'import json,sys; d=json.loads(sys.argv[1]); assert d["buildSha"] == sys.argv[2] and d["version"] == "0.14.0"' "$ready_health" "$head_sha" || fail "identidade de build V92 não confere"
  actual_versions="$(docker compose --project-name "$compose_project" exec -T postgres psql -X -v ON_ERROR_STOP=1 -At -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "select string_agg(version, ',' order by version::integer) from flyway_schema_history where success")"
  expected_versions="$(seq 1 92 | grep -vx 88 | paste -sd, -)"
  [[ "$actual_versions" == "$expected_versions" ]] || fail "histórico Flyway V92 divergente"
  frontend_identity="$(docker compose --project-name "$compose_project" exec -T frontend wget -q -O - http://127.0.0.1:3000/)"
  grep -Fq "0.14.0+${head_sha:0:12}" <<<"$frontend_identity" || fail "identidade do frontend não confere"
fi

# Same projects as CI: every flow in Chromium, the iOS-like WebKit subset only.
(
  cd frontend
  npm run test:e2e -- --project=chromium
  npm run test:e2e -- --project=webkit-mobile --grep 'v0.11 / 11.[246]|v0.12 / I[12]|I3:'
)

cleanup_stack
stack_created=false
trap - EXIT

printf 'Gate %s concluído com sucesso.\n' "$MODE"
printf 'Fim UTC: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
printf 'Evidência local: %s\n' "$evidence_file"
