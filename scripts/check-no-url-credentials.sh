#!/usr/bin/env bash
# Public-repo hygiene: fails on URL credentials (scheme://user:pass@host) and token-like literals in tracked files.
set -u
cd "$(dirname "$0")/.."
bad=$(git grep -InE -e '[a-z][a-z0-9+.-]*://[^/[:space:]:@"'"'"']+:[^/[:space:]@"'"'"']+@[A-Za-z0-9._-]+' \
  -e 'ghp_[A-Za-z0-9]{20,}' -e 'github_pat_[A-Za-z0-9_]{20,}' -e 'AKIA[0-9A-Z]{16}' -e '-----BEGIN [A-Z ]*PRIVATE KEY-----' \
  -- . ':!package-lock.json' ':!scripts/check-no-url-credentials.sh' ':!public/**' ':!tests/fixtures/**')
if [ -n "$bad" ]; then echo "credential-like literals found:"; echo "$bad"; exit 1; fi
echo "check-no-url-credentials: ok"
