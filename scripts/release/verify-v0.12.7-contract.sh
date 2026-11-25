#!/usr/bin/env bash
# v0.12.7 (ADR-0079): first release after v0.12.3 whose artifacts carry their own
# version. Runs the COMPLETE historical chain (v0.12.3 -> ... -> v0.6) as the
# registered heir, then enforces its own schema head and the v0.12.4-v0.12.7
# invariants. Does not declare the release published (see release-gate.sh final).
set -Eeuo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
cd "$ROOT"
fail() { printf 'ERRO: %s\n' "$*" >&2; exit 1; }
source "$SCRIPT_DIR/release-lineage.sh"

# One process (no pipe: under pipefail a SIGPIPE could turn a match into a pass).
# Works per STATEMENT: strips "--" comments (e.g. a documented manual rollback),
# joins lines and splits on ";", so split or chained statements are still caught.
ramuvi_sql_has_destructive_statement() {
  awk '
    { line = tolower($0); sub(/--.*/, "", line); sql = sql " " line }
    END {
      count = split(sql, statements, ";")
      for (i = 1; i <= count; i++) {
        statement = statements[i]
        gsub(/[[:space:]]+/, " ", statement)
        if (statement ~ /^ ?(drop|truncate|delete|update) / \
            || statement ~ / drop (column|table|constraint|index|default|not null)/ \
            || statement ~ / rename / || statement ~ / alter column [^ ]+ (set data )?type /) found = 1
      }
      exit found ? 0 : 1
    }
  ' "$1"
}

VERSION=0.12.7
entry="$(ramuvi_heir_entry "$VERSION")" || fail "v$VERSION não está registrada em release-lineage.sh"
schema_head="$(cut -d'|' -f2 <<<"$entry")"
[[ "$(cut -d'|' -f3 <<<"$entry")" == "$(basename "${BASH_SOURCE[0]}")" ]] ||
  fail "release-lineage.sh aponta v$VERSION para outro contrato"

# A later registered heir (v0.13.0+) runs this contract as part of ITS chain: artifacts then
# carry the heir's version and migrations beyond V75 belong to the heir's own contract.
heir="${RAMUVI_CONTRACT_HEIR:-$VERSION}"
artifact_version="$(awk '/<artifactId>ramuvi-api<\/artifactId>/ { a = 1; next }
  a && /<version>/ { sub(/^.*<version>/, ""); sub(/<\/version>.*$/, ""); print; exit }' backend/pom.xml)"
inherited=0
if [[ "$heir" != "$VERSION" ]]; then
  ramuvi_inherited_version_ok "$artifact_version" ||
    fail "v$VERSION só aceita a versão $artifact_version quando invocada pela herdeira registrada"
  inherited=1
fi

# 1. Exact artifact identity (pom, package.json, lock) — no range: own version, or exactly the heir's.
ARENA_RELEASE_VERSION="$( ((inherited)) && echo "$heir" || echo "$VERSION")" "$SCRIPT_DIR/check-metadata.sh" >/dev/null ||
  fail "artefatos devem estar exatamente em $VERSION"

# 2. Every historical guarantee, invoked as the registered heir.
RAMUVI_CONTRACT_HEIR="$heir" "$SCRIPT_DIR/verify-v0.12.3-contract.sh" >/dev/null ||
  fail "contrato histórico (v0.12.3 e anteriores) violado"

# 3. Schema head: V74/V75 present once, additive, nothing beyond the registered head.
MIGRATIONS=backend/src/main/resources/db/migration
for ((n = 74; n <= schema_head; n++)); do
  found=("$MIGRATIONS"/V${n}__*.sql)
  [[ -f "${found[0]}" && ${#found[@]} -eq 1 ]] || fail "migration V${n} ausente ou duplicada"
  ! ramuvi_sql_has_destructive_statement "${found[0]}" || fail "V${n} deve ser aditiva"
done
beyond=("$MIGRATIONS"/V$((schema_head + 1))__*.sql)
((inherited)) || [[ ! -e "${beyond[0]}" ]] || fail "V$((schema_head + 1)) exige registrar um novo herdeiro e contrato"

# 4. v0.12.4-v0.12.7 invariants that a refactor must not silently undo.
grep -q 'static boolean isTeacher(Principal principal)' backend/src/main/java/br/com/arenadev/realtime/SessionSocketHandler.java &&
  grep -q 'if (isTeacher(socket.getPrincipal()))' backend/src/main/java/br/com/arenadev/realtime/SessionSocketHandler.java ||
  fail 'Canal docente do WebSocket deve exigir ROLE_TEACHER'
grep -q 'throw new AccountJourneysUnavailable()' frontend/lib/verified-study-api.ts ||
  fail 'Conta verificada não pode recorrer a credenciais DEVICE de Jornadas'
grep -q 'LearningCheckService.ProjectorStateView learningCheck' backend/src/main/java/br/com/arenadev/realtime/SessionRuntimeSnapshotService.java ||
  fail 'Snapshot público do projetor deve expor a verificação formativa (aditivo)'
grep -q 'role="tabpanel"' frontend/components/ui/Tabs.tsx ||
  fail 'Tabs do Design System devem expor tabpanel'
grep -q 'APP_SESSION_JDBC\|spring.session\|SPRING_SESSION' "$MIGRATIONS"/V74__*.sql ||
  fail 'V74 (sessões persistentes) ausente'

# 5. Build identity: the deployed revision is observable without exposing secrets.
grep -q '<goal>build-info</goal>' backend/pom.xml || fail 'backend deve gerar build-info com a versão'
grep -q '"version", version' backend/src/main/java/br/com/arenadev/controller/HealthController.java ||
  fail '/api/health deve informar a versão do artefato'
for dockerfile in backend/Dockerfile frontend/Dockerfile; do
  grep -q 'org.opencontainers.image.revision' "$dockerfile" || fail "$dockerfile sem label de revisão"
done
grep -q 'RAMUVI_BUILD_IDENTITY' frontend/next.config.ts && grep -q '"ramuvi-build"' frontend/app/layout.tsx ||
  fail 'frontend deve publicar <meta name="ramuvi-build">'

# 6. Documentation and fail-closed operational acceptance.
for doc in AUDIT ARCHITECTURE_BASELINE IMPLEMENTATION_PLAN ACCEPTANCE_CRITERIA V013_READINESS RELEASE_CANDIDATE; do
  test -s "docs/v0.12.7/$doc.md" || fail "docs/v0.12.7/$doc.md ausente"
done
test -s docs/adr/ADR-0079-release-lineage-and-build-identity.md || fail 'ADR-0079 ausente'
python3 "$SCRIPT_DIR/v011-readiness.py" \
  --attestation docs/v0.12.7/RELEASE_ACCEPTANCE_TEMPLATE.json \
  --expected-version "$VERSION" --check-template >/dev/null ||
  fail "aceite v$VERSION deve iniciar NO-GO com todos os gates herdados"

printf 'Contrato v%s: cadeia histórica completa como herdeira, schema V%s aditivo, canal docente/contas isolados, identidade de build e aceite NO-GO.\n' \
  "$VERSION" "$schema_head"
