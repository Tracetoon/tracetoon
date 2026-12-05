#!/usr/bin/env bash
# `bun install --frozen-lockfile`, tried up to three times. A runner sometimes
# fails to download or unpack a package tarball (integrity or extraction
# errors), which ejected PRs from the merge queue; the cache is cleared between
# attempts so a bad download isn't reused.
set -u
for attempt in 1 2 3; do
  if bun install --frozen-lockfile; then exit 0; fi
  if [ "$attempt" -lt 3 ]; then
    echo "::warning::bun install failed (attempt $attempt of 3); clearing the cache and retrying"
    bun pm cache rm || true
    sleep 10
  fi
done
echo "::error::bun install failed three times"
exit 1
