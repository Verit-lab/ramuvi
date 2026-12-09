#!/usr/bin/env bash
set -euo pipefail

# Browser binaries and OS dependencies are provided by the pinned Playwright image.
# The test command itself is unchanged; tests reach Compose's loopback ports via host
# networking on the Linux GitHub Actions runner.
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
image="mcr.microsoft.com/playwright:v1.65.2-noble"

test -d "$root/frontend/node_modules/@playwright"
test -f "$root/frontend/package.json"

docker run --rm --init --network host --ipc host \
  --volume "$root:/workspace" --workdir /workspace/frontend \
  --env CI \
  --env PLAYWRIGHT_HTML_OUTPUT_DIR \
  --env E2E_TEACHER_USERNAME \
  --env E2E_TEACHER_PASSWORD \
  --env E2E_API_URL \
  --env E2E_BROWSER_API_URL \
  --env E2E_FRONTEND_URL \
  --env E2E_INTERACTIVE_ENABLED \
  --env E2E_INTERACTIVE_PUBLICATION_ENABLED \
  --env E2E_TEAMS_INTEGRATED \
  "$image" npm run test:e2e -- "$@"
