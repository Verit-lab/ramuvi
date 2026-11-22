#!/usr/bin/env bash
# v0.12.3 inherits ALL V73 checks, then enforces verified-account isolation.
set -Eeuo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
cd "$ROOT"
fail() { printf 'ERRO: %s\n' "$*" >&2; exit 1; }

RAMUVI_V0122_EXPECTED_VERSION=0.12.3 "$SCRIPT_DIR/verify-v0.12.2-contract.sh" >/dev/null

# Account identity must not reuse someone else's remembered browser credential.
! grep -q 'fetchAllStudyLiveSessions' frontend/app/learn/page.tsx ||
  fail 'Home autenticada ainda consulta tokens locais de outra turma'
grep -q 'fetchStudentOidcSession' frontend/app/learn/live/page.tsx ||
  fail '/learn/live precisa distinguir conta verificada de convidado'
grep -q 'if (access === "guest") return <GuestLivePage' frontend/app/learn/live/page.tsx ||
  fail 'Fluxo de convidado deve ser explicitamente separado da conta'
grep -q 'MemberLiveClasses showEmptyState' frontend/app/learn/live/page.tsx ||
  fail 'Conta deve usar ingresso de membro autorizado pelo backend'
grep -q 'if (accountWasObserved()) throw new StudentAccountSessionUnavailable()' frontend/lib/student-oidc-api.ts ||
  fail 'Retirada da rota OIDC não pode liberar claims locais silenciosamente'

test -s docs/v0.12.3/RELEASE_PLAN_AND_AUDIT.md || fail 'diagnóstico v0.12.3 ausente'
test -s docs/v0.12.4/REFACTOR_BACKLOG.md || fail 'backlog arquitetural ausente'
test -s scripts/engineering/inventory-v0123.py || fail 'inventário reproduzível ausente'
python3 scripts/release/v011-readiness.py \
  --attestation docs/v0.12.3/RELEASE_ACCEPTANCE_TEMPLATE.json \
  --expected-version 0.12.3 --check-template >/dev/null ||
  fail 'aceite v0.12.3 deve iniciar NO-GO com gates completos'
printf 'Contrato v0.12.3: isolamento OIDC, legado explícito, V73 herdada e NO-GO operacional preservados.\n'
