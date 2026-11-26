#!/usr/bin/env bash
# v0.13.3 Content Ingestion & Notion Reliability — V76 unchanged.
set -Eeuo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR/../.."
source "$SCRIPT_DIR/release-lineage.sh"
fail() { printf 'ERRO: %s\n' "$*" >&2; exit 1; }
VERSION=0.13.3
[[ "$(ramuvi_heir_entry "$VERSION")" == "0.13.3|76|verify-v0.13.3-contract.sh" ]] || fail "herdeira não registrada"
heir="${RAMUVI_CONTRACT_HEIR:-$VERSION}"
if [[ "$heir" != "$VERSION" ]]; then
  ramuvi_inherited_version_ok "$heir" || fail "herdeira não registrada"
fi
ARENA_RELEASE_VERSION="$heir" "$SCRIPT_DIR/check-metadata.sh" >/dev/null
RAMUVI_CONTRACT_HEIR="$heir" "$SCRIPT_DIR/verify-v0.13.2-contract.sh" >/dev/null
SRC=backend/src/main/java/br/com/arenadev/content/ingestion
grep -q 'enum ImportOrganization { WHOLE, AUTO, CUSTOM, AI_ASSISTED }' "$SRC/ContentIngestionService.java" || fail "organização explícita ausente"
grep -q 'importOrganization() != ImportOrganization.AI_ASSISTED' "$SRC/ContentIngestionService.java" || fail "consentimento explícito IA ausente"
! grep -q 'blocks.size() >= 48' "$SRC/TextSourceAdapter.java" || fail "truncamento silencioso"
grep -q 'app.notion.com' "$SRC/NotionSourceAdapter.java" || fail "URL moderna não suportada"
test -s backend/src/test/java/br/com/arenadev/integration/provider/notion/NotionDelegatedOAuthServiceTest.java || fail "teste OAuth ausente"
for doc in IMPLEMENTATION_PLAN ACCEPTANCE_CRITERIA RELEASE_CANDIDATE; do
  test -s "docs/v0.13.3/$doc.md" || fail "documento $doc ausente"
done
python3 "$SCRIPT_DIR/v011-readiness.py" --attestation docs/v0.13.3/RELEASE_ACCEPTANCE_TEMPLATE.json --expected-version "$VERSION" --check-template >/dev/null
printf 'Contrato v%s: V76, cadeia histórica completa e aceite NO-GO.\n' "$VERSION"
