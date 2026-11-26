#!/usr/bin/env bash
# v0.13.1 Content Explorer & Reuse (ADR-0079 lineage). Shares schema head V76 with v0.13.0:
# the artifact version selects this contract. Runs the COMPLETE historical chain
# (v0.13.0 -> ... -> v0.6) as the registered heir, then enforces the v0.13.1 invariants.
# Does not declare the release published.
set -Eeuo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
cd "$ROOT"
fail() { printf 'ERRO: %s\n' "$*" >&2; exit 1; }
source "$SCRIPT_DIR/release-lineage.sh"

eval "$(awk '/^ramuvi_sql_has_destructive_statement\(\) \{/,/^\}/' "$SCRIPT_DIR/verify-v0.12.7-contract.sh")"
declare -F ramuvi_sql_has_destructive_statement >/dev/null || fail 'detector de SQL destrutivo indisponível'

VERSION=0.13.1
entry="$(ramuvi_heir_entry "$VERSION")" || fail "v$VERSION não está registrada em release-lineage.sh"
schema_head="$(cut -d'|' -f2 <<<"$entry")"
[[ "$(cut -d'|' -f3 <<<"$entry")" == "$(basename "${BASH_SOURCE[0]}")" ]] ||
  fail "release-lineage.sh aponta v$VERSION para outro contrato"
previous_head="$(ramuvi_heir_entry 0.13.0 | cut -d'|' -f2)"
[[ "$schema_head" == "$previous_head" ]] ||
  fail "v$VERSION não cria migration: deve manter a cabeça V$previous_head da v0.13.0"

# Preserve exact version pins for this contract and any registered successor.
heir="${RAMUVI_CONTRACT_HEIR:-$VERSION}"
artifact_version="$(awk '/<artifactId>ramuvi-api<\/artifactId>/ { a = 1; next }
  a && /<version>/ { sub(/^.*<version>/, ""); sub(/<\/version>.*$/, ""); print; exit }' backend/pom.xml)"
if [[ "$heir" != "$VERSION" ]]; then
  ramuvi_inherited_version_ok "$artifact_version" ||
    fail "v$VERSION só aceita a versão $artifact_version quando invocada pela herdeira registrada"
fi
ARENA_RELEASE_VERSION="$heir" "$SCRIPT_DIR/check-metadata.sh" >/dev/null ||
  fail "artefatos devem corresponder exatamente à versão autorizada $heir"

RAMUVI_CONTRACT_HEIR="$heir" "$SCRIPT_DIR/verify-v0.13.0-contract.sh" >/dev/null ||
  fail "contrato histórico (v0.13.0 e anteriores) violado"

# 3. Schema: no migration beyond the shared head (no migration only to follow the version).
MIGRATIONS=backend/src/main/resources/db/migration
beyond=("$MIGRATIONS"/V$((schema_head + 1))__*.sql)
[[ "$heir" != "$VERSION" || ! -e "${beyond[0]}" ]] || fail "V$((schema_head + 1)) exige registrar um novo herdeiro e contrato"

# 4. v0.13.1 invariants that a refactor must not silently undo.
EXPLORER=frontend/components/ContentExplorer.tsx
grep -q '<AnchoredMarkdown outline={outline}' "$EXPLORER" ||
  fail 'explorador deve reutilizar o leitor canônico (AnchoredMarkdown) com o outline do backend'
! grep -q 'setViewMode' "$EXPLORER" || fail 'selecionar um nó do mapa não pode trocar para a aba Leitura'
grep -q 'role="separator"' "$EXPLORER" && grep -q 'onDividerKeyDown' "$EXPLORER" ||
  fail 'divisor do painel deve ter alternativa por teclado'
! grep -q 'function baseSlug\|slugify' frontend/lib/content-explorer.ts || fail 'projeção do mapa não pode gerar âncoras'
INGESTION=backend/src/main/java/br/com/arenadev/content/ingestion
grep -q 'LIBRARY' "$INGESTION/ContentIngestionSource.java" || fail 'origem LIBRARY ausente'
grep -q 'requireReusableLibraryResource' "$INGESTION/ContentIngestionService.java" ||
  fail 'prévia da Biblioteca deve resolver o material no backend'
MATERIALIZE="$INGESTION/JourneyDraftMaterializationService.java"
grep -q 'Gere a prévia novamente' "$MATERIALIZE" || fail 'materialização deve recusar revisão alterada após a prévia'
grep -q 'resourceService.createMaterialized' "$MATERIALIZE" ||
  fail 'conteúdo materializado deve passar pelo canonicalizador (outline, HTML estático, mídia)'
grep -q 'linkedLibraryResource' "$MATERIALIZE" || fail 'etapa integral deve usar o snapshot do backend'
grep -q 'resources.findByIdForShare(origin.resourceId())' "$MATERIALIZE" ||
  fail 'materialização deve ler a origem com lock compartilhado (revisão validada = revisão congelada)'
grep -q 'library.getContentSha256());' "$MATERIALIZE" ||
  fail 'source_content_sha256 das cópias deve ser o hash da revisão de origem (ADR-0084)'
grep -q 'requireOwnedReferences' backend/src/main/java/br/com/arenadev/content/LearningResourceService.java ||
  fail 'referências de mídia devem ser validadas na gravação'
grep -q '64:ff9b:1::/48' backend/src/main/java/br/com/arenadev/content/media/SafeMediaFetcher.java &&
  grep -q 'Teredo' backend/src/main/java/br/com/arenadev/content/media/SafeMediaFetcher.java ||
  fail 'classificação IPv6 deve bloquear NAT64 local e Teredo'
! grep -qE 'allowed-hosts:.*[:,]s3\.us-west-2\.amazonaws\.com' backend/src/main/resources/application.yml ||
  fail 'allowlist padrão não pode incluir o endpoint S3 genérico'
grep -q 'bytesPerPixel' backend/src/main/java/br/com/arenadev/content/media/RasterImageProcessor.java ||
  fail 'decodificação raster deve limitar memória por profundidade de cor'
grep -q 'MERMAID_RENDER_TIMEOUT_MS' frontend/components/mermaid-render.ts || fail 'renderização Mermaid deve ter tempo limite'
! grep -q '<img\b' frontend/components/SafeMarkdown.tsx || fail 'leitor não pode carregar imagens externas'
grep -q '<SegmentedMarkdown' frontend/components/study/JourneyContentReader.tsx ||
  fail 'Learn deve segmentar destaques do Notion como a Biblioteca'
grep -q "img-src 'self' data: blob:" frontend/lib/security-headers.ts || fail 'CSP de imagens não pode ser ampliada'
grep -q "frame-src 'none'" frontend/lib/security-headers.ts || fail 'CSP não pode liberar frames (v0.13.2 exige origem isolada)'
test -x "$SCRIPT_DIR/media-capacity.sh" || fail 'monitor de ocupação do volume de mídia ausente'

# 5. Documentation and fail-closed operational acceptance.
for doc in AUDIT CONTENT_EXPLORER_SPEC LIBRARY_TO_JOURNEY_SPEC IMPLEMENTATION_PLAN ACCEPTANCE_CRITERIA RELEASE_CANDIDATE; do
  test -s "docs/v0.13.1/$doc.md" || fail "docs/v0.13.1/$doc.md ausente"
done
python3 "$SCRIPT_DIR/v011-readiness.py" \
  --attestation docs/v0.13.1/RELEASE_ACCEPTANCE_TEMPLATE.json \
  --expected-version "$VERSION" --check-template >/dev/null ||
  fail "aceite v$VERSION deve iniciar NO-GO com todos os gates herdados"

printf 'Contrato v%s: cadeia histórica completa como herdeira (v0.13.0), schema V%s compartilhado sem nova migration, explorador sobre o leitor canônico, Biblioteca → Jornada resolvida no backend e aceite NO-GO.\n' \
  "$VERSION" "$schema_head"
