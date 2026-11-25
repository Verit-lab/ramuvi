#!/usr/bin/env bash
# Release candidate contract. Preserves all v0.10 guarantees and enforces the
# additive v0.11 schema/features without declaring the release published.
# A green contract is NOT the operational GO: v011-readiness.py decides that.
set -Eeuo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
cd "$PROJECT_ROOT"

fail() { printf 'ERRO: %s\n' "$*" >&2; exit 1; }
source "$SCRIPT_DIR/release-lineage.sh"
"$SCRIPT_DIR/verify-v0.10-contract.sh"

# The v0.11 schema line: V57-V58 (material presentation) plus the additive
# pre-GO hardening V59-V61, learner/assessment additions V62-V65,
# gradual Journey chapter release V66, and additive overwrite snapshots V67.
V011_LAST_MIGRATION=67
for ((n = 57; n <= V011_LAST_MIGRATION; n++)); do
  migrations=(backend/src/main/resources/db/migration/V${n}__*.sql)
  [[ -f "${migrations[0]}" && ${#migrations[@]} -eq 1 ]] || \
    fail "migration V${n} ausente ou duplicada"
done
extra=(backend/src/main/resources/db/migration/V$((V011_LAST_MIGRATION + 1))__*.sql)
if [[ -e "${extra[0]}" ]]; then
  [[ "$(node -p 'require("./frontend/package.json").version')" =~ ^0\.12\.[0123](-dev\.[1234])?$ ]] ||
    ramuvi_inherited_version_ok "$(node -p 'require("./frontend/package.json").version')" ||
    fail "V68 somente pode existir na linha pré-release v0.12"
fi

required=(
  backend/src/main/java/br/com/arenadev/learning/presentation/MaterialPublicationController.java
  backend/src/main/java/br/com/arenadev/learning/presentation/MaterialPublicationService.java
  frontend/components/ProjectedMaterialReader.tsx
  frontend/lib/material-presentation-api.ts
  frontend/lib/material-section-sync.ts
  frontend/lib/security-headers.ts
  docs/adr/ADR-0067-material-presentation-v011.md
  docs/v0.11/11.6_ACCEPTANCE_TEMPLATE.json
  scripts/release/v011-readiness.py
  scripts/release/tests/test_v011_readiness.py
  scripts/release/rehearse-v010-v011-rollback.sh
)
for path in "${required[@]}"; do
  [[ -f "$path" ]] || fail "contrato v0.11 ausente: $path"
done

grep -q 'uq_arena_material_active_session' backend/src/main/resources/db/migration/V57__*.sql || \
  fail "unicidade da apresentação ativa por sessão não persistida"
grep -q "status in ('ACTIVE','REVOKED')" backend/src/main/resources/db/migration/V57__*.sql || \
  fail "estado de revogação da publicação não restrito"
grep -q 'primary key (session_id, request_id)' backend/src/main/resources/db/migration/V58__*.sql || \
  fail "idempotência dos comandos de seção não persistida"
grep -q '/api/projector/{code}/material' \
  backend/src/main/java/br/com/arenadev/learning/presentation/MaterialPublicationController.java || \
  fail "endpoint público mínimo do projetor ausente"
grep -q "frame-ancestors 'none'" frontend/lib/security-headers.ts || \
  fail "CSP do frontend perdeu frame-ancestors"
grep -q "object-src 'none'" frontend/lib/security-headers.ts || \
  fail "CSP do frontend perdeu object-src"
grep -q 'v0.11 / 11.6' frontend/e2e/arena-shell.spec.ts || \
  fail "cenário E2E de dois projetores 11.6 ausente"
python3 scripts/release/v011-readiness.py \
  --attestation docs/v0.11/11.6_ACCEPTANCE_TEMPLATE.json --check-template >/dev/null || \
  fail "template de aceite 11.6 deixou de iniciar NO-GO"

node -e 'const v=require("./frontend/package.json").version; if(!/^(?:0\.11\.[01](?:-(?:rc|beta)\.[0-9]+)?|0\.12\.[0123](-dev\.[1234])?)$/.test(v)) process.exit(1)' ||
  ramuvi_inherited_version_ok "$(node -p 'require("./frontend/package.json").version')" || \
  fail "artefatos incompatíveis com v0.11 ou as versões herdeiras 0.12.0–0.12.3"

printf 'Contrato mínimo v0.11 verificado: baseline v0.10 + Flyway V57–V%s, %s.\n' \
  "$V011_LAST_MIGRATION" "$(node -p 'require("./frontend/package.json").version')"
