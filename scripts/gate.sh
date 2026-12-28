#!/usr/bin/env bash
# The one deterministic gate: the same command runs locally, in review and in CI.
# Optional: GATE_SCOPE=<file with one glob per line> fails if the branch touches files outside it.
# Optional: GATE_SKIP_E2E=1 skips Playwright (only for a quick local loop, never for a handoff).
set -euo pipefail
cd "$(dirname "$0")/.."

step() { echo "== gate: $*"; }

if [ -n "${GATE_SCOPE:-}" ]; then
  step "scope ($GATE_SCOPE)"
  base=$(git merge-base origin/main HEAD)
  bad=0
  while IFS= read -r f; do
    ok=0
    while IFS= read -r pat; do
      [ -z "$pat" ] && continue
      # shellcheck disable=SC2053 # glob match is the point
      [[ "$f" == $pat ]] && { ok=1; break; }
    done < "$GATE_SCOPE"
    [ "$ok" = 1 ] || { echo "out of scope: $f"; bad=1; }
  done < <(git diff --name-only "$base"...HEAD)
  [ "$bad" = 0 ] || { echo "gate: FAIL (files outside scope)"; exit 1; }
fi

[ -d node_modules ] || { step install; npm ci; }
step lint;  npm run -s lint
step test;  npm test -s
step build; npm run -s build
if [ "${GATE_SKIP_E2E:-}" != 1 ]; then step e2e; npx playwright test; fi
echo "gate: PASS"
