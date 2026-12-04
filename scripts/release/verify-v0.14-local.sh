#!/usr/bin/env bash
# Technical candidate verification; never approves a release, pushes, or deploys.
set -Eeuo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$root"
[[ -z "$(git status --porcelain)" ]] || { echo "Commit the candidate locally before verification." >&2; exit 1; }
sha="$(git rev-parse HEAD)"
mkdir -p release-evidence
log="release-evidence/v0.14-local-${sha:0:12}-$(date -u +%Y%m%dT%H%M%SZ).log"
exec > >(tee "$log") 2>&1
echo "LOCAL TECHNICAL GATE SHA=$sha; not a release attestation"
scripts/release/verify-v0.14.0-contract.sh
python3 -m unittest discover -s scripts/release/tests -p 'test_*.py'
(cd backend && mvn -B -ntp verify)
(cd frontend && npm ci && npm audit --audit-level=moderate && npm run lint && npm run format:check && npm test && npm run typecheck && npm run build)
docker compose config --quiet
POSTGRES_PASSWORD=qa-local-db-password APP_FRONTEND_URL=https://arena.example.test APP_ALLOWED_ORIGIN_PATTERNS=https://arena.example.test APP_TEACHER_USERNAME=professor APP_TEACHER_PASSWORD=qa-local-teacher-password NEXT_PUBLIC_API_URL=https://api.arena.example.test docker compose -f compose.yaml -f compose.prod.yaml config --quiet
[[ -z "$(git status --porcelain)" && "$(git rev-parse HEAD)" == "$sha" ]] || { echo "Candidate changed during verification" >&2; exit 1; }
echo "TECHNICAL BASELINE PASSED SHA=$sha (browser integration, operational acceptance and remote CI are separate gates)"
