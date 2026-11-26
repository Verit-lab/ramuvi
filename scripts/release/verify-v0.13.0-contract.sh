#!/usr/bin/env bash
# v0.13.0 Rich Content & Media (ADR-0079 lineage; ADR-0080, ADR-0081). Runs the COMPLETE
# historical chain (v0.12.7 -> ... -> v0.6) as the registered heir, then enforces its own
# schema head and the content/media invariants. Does not declare the release published.
set -Eeuo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
cd "$ROOT"
fail() { printf 'ERRO: %s\n' "$*" >&2; exit 1; }
source "$SCRIPT_DIR/release-lineage.sh"

# Same per-statement destructive SQL detector as the v0.12.7 contract (single source).
eval "$(awk '/^ramuvi_sql_has_destructive_statement\(\) \{/,/^\}/' "$SCRIPT_DIR/verify-v0.12.7-contract.sh")"
declare -F ramuvi_sql_has_destructive_statement >/dev/null || fail 'detector de SQL destrutivo indisponível'

VERSION=0.13.0
entry="$(ramuvi_heir_entry "$VERSION")" || fail "v$VERSION não está registrada em release-lineage.sh"
schema_head="$(cut -d'|' -f2 <<<"$entry")"
[[ "$(cut -d'|' -f3 <<<"$entry")" == "$(basename "${BASH_SOURCE[0]}")" ]] ||
  fail "release-lineage.sh aponta v$VERSION para outro contrato"

# A later registered heir (v0.13.1+) runs this contract as part of ITS chain (ADR-0079): the
# artifacts then carry exactly the heir's version; every other check below stays unchanged.
heir="${RAMUVI_CONTRACT_HEIR:-$VERSION}"
artifact_version="$(awk '/<artifactId>ramuvi-api<\/artifactId>/ { a = 1; next }
  a && /<version>/ { sub(/^.*<version>/, ""); sub(/<\/version>.*$/, ""); print; exit }' backend/pom.xml)"
inherited=0
if [[ "$heir" != "$VERSION" ]]; then
  ramuvi_inherited_version_ok "$artifact_version" ||
    fail "v$VERSION só aceita a versão $artifact_version quando invocada pela herdeira registrada"
  inherited=1
fi

# 1. Exact artifact identity — no range: own version, or exactly the registered heir's.
ARENA_RELEASE_VERSION="$( ((inherited)) && echo "$heir" || echo "$VERSION")" "$SCRIPT_DIR/check-metadata.sh" >/dev/null ||
  fail "artefatos devem estar exatamente em $VERSION"

# 2. Every historical guarantee (v0.12.7 and its chain), invoked as the registered heir.
RAMUVI_CONTRACT_HEIR="$( ((inherited)) && echo "$heir" || echo "$VERSION")" "$SCRIPT_DIR/verify-v0.12.7-contract.sh" >/dev/null ||
  fail "contrato histórico (v0.12.7 e anteriores) violado"

# 3. Schema head: V76.. present once, additive, nothing beyond the registered head.
MIGRATIONS=backend/src/main/resources/db/migration
for ((n = 76; n <= schema_head; n++)); do
  found=("$MIGRATIONS"/V${n}__*.sql)
  [[ -f "${found[0]}" && ${#found[@]} -eq 1 ]] || fail "migration V${n} ausente ou duplicada"
  ! ramuvi_sql_has_destructive_statement "${found[0]}" || fail "V${n} deve ser aditiva"
done
beyond=("$MIGRATIONS"/V$((schema_head + 1))__*.sql)
((inherited)) || [[ ! -e "${beyond[0]}" ]] || fail "V$((schema_head + 1)) exige registrar um novo herdeiro e contrato"
grep -q 'create table content_assets' "$MIGRATIONS"/V76__*.sql || fail 'V76 deve criar content_assets'

# 4. Content and media invariants (ADR-0080/0081) that a refactor must not silently undo.
grep -q 'PARSER_VERSION = "arena-outline-v2"' backend/src/main/java/br/com/arenadev/content/ContentCanonicalizer.java ||
  fail 'outline canônico deve ser arena-outline-v2'
test -s backend/src/test/resources/content/outline-parity.json || fail 'fixtures de paridade de âncoras ausentes'
grep -q 'outline-parity.json' frontend/tests/content-anchors.test.ts ||
  fail 'leitor deve verificar as mesmas fixtures de paridade do backend'
grep -q 'remarkHeadingIds' frontend/components/SafeMarkdown.tsx || fail 'SafeMarkdown deve aplicar âncoras canônicas'
! grep -q 'function baseSlug' frontend/components/LibraryContentViews.tsx || fail 'frontend não pode gerar slugs próprios'
grep -q 'serveReferenced' backend/src/main/java/br/com/arenadev/content/media/ContentAssetService.java ||
  fail 'mídia deve ser servida somente quando referenciada pelo corpo autorizado'
grep -q "sandbox" backend/src/main/java/br/com/arenadev/content/media/ContentAssetService.java ||
  fail 'respostas de mídia devem carregar CSP sandbox'
grep -q 'ATOMIC_MOVE' backend/src/main/java/br/com/arenadev/content/media/MediaStore.java ||
  fail 'mídia deve ser finalizada por movimento atômico'
SVG=backend/src/main/java/br/com/arenadev/content/media/SvgSanitizer.java
grep -q 'disallow-doctype-decl", true' "$SVG" && grep -q 'external-general-entities", false' "$SVG" &&
  ! grep -qE '"(script|foreignObject|style|use|image)"' "$SVG" ||
  fail 'SVG deve usar parser sem DTD/entidades externas e allowlist sem elementos ativos'
grep -q 'resolver(new PublicOnlyResolverGroup' backend/src/main/java/br/com/arenadev/content/media/SafeMediaFetcher.java &&
  grep -q 'followRedirect(false)' backend/src/main/java/br/com/arenadev/content/media/SafeMediaFetcher.java ||
  fail 'download de mídia deve fixar a conexão em IPs públicos validados e revalidar redirecionamentos'
! grep -q 'httpclient5' backend/pom.xml || fail 'httpclient5 trocaria o cliente HTTP de todos os RestClient (OAuth/OIDC)'
grep -q 'media_data:/var/lib/ramuvi/media' compose.yaml || fail 'backend deve montar o volume persistente de mídia'
grep -q 'chown arena:arena /var/lib/ramuvi/media' backend/Dockerfile || fail 'volume de mídia deve pertencer ao usuário não root'
OFFLINE=frontend/components/offline/OfflineJourneys.tsx
grep -q '<SafeMarkdown' "$OFFLINE" && grep -q 'decryptPacket' "$OFFLINE" &&
  grep -q 'const OFFLINE_READER = "/learn/offline";' frontend/public/sw.js ||
  fail 'leitor offline deve usar o renderizador compartilhado e pacotes cifrados (ADR-0083)'
grep -q 'if (isDomainRequest(url)) return;' frontend/public/sw.js || fail 'SW não pode interceptar /api nem /ws'
for script in backup-media.sh verify-media-backup.sh media-inventory.sh; do
  test -x "$SCRIPT_DIR/$script" || fail "$script ausente ou não executável"
done
grep -q 'exige --media-backup' "$SCRIPT_DIR/release-gate.sh" || fail 'gate final deve exigir backup de mídia a partir de V76'
grep -q "img-src 'self' data: blob:" frontend/lib/security-headers.ts || fail 'CSP de imagens não pode ser ampliada'

# 5. Documentation and fail-closed operational acceptance.
for doc in AUDIT CONTENT_SPEC MEDIA_SECURITY IMPLEMENTATION_PLAN ACCEPTANCE_CRITERIA OPERATIONS RELEASE_CANDIDATE; do
  test -s "docs/v0.13.0/$doc.md" || fail "docs/v0.13.0/$doc.md ausente"
done
test -s docs/adr/ADR-0080-canonical-outline-v2-and-reader-anchors.md || fail 'ADR-0080 ausente'
test -s docs/adr/ADR-0081-content-media-assets-storage-and-authorization.md || fail 'ADR-0081 ausente'
python3 "$SCRIPT_DIR/v011-readiness.py" \
  --attestation docs/v0.13.0/RELEASE_ACCEPTANCE_TEMPLATE.json \
  --expected-version "$VERSION" --check-template >/dev/null ||
  fail "aceite v$VERSION deve iniciar NO-GO com todos os gates herdados"

printf 'Contrato v%s: cadeia histórica completa como herdeira, schema V%s aditivo, âncoras canônicas, mídia contextual/imutável, volume persistente e aceite NO-GO.\n' \
  "$VERSION" "$schema_head"
