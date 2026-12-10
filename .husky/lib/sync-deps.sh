#!/bin/bash

# Reinstall when dependencies or the Prisma schema changed between two
# revisions. postinstall runs prisma generate, so the client is regenerated too.
# Usage: sync-deps.sh <old-rev> <new-rev>

OLD_REV="$1"
NEW_REV="$2"

# A null old revision means a fresh clone or worktree: setup installs there.
if [ -z "$OLD_REV" ] || [ "$OLD_REV" = "0000000000000000000000000000000000000000" ]; then
  exit 0
fi

CHANGED=$(git diff --name-only "$OLD_REV" "$NEW_REV" -- pnpm-lock.yaml prisma/schema.prisma 2>/dev/null)

if [ -n "$CHANGED" ]; then
  echo "Changed: $(echo "$CHANGED" | tr '\n' ' ')"
  echo "Running pnpm install --frozen-lockfile (regenerates the Prisma client)..."
  pnpm install --frozen-lockfile || echo "pnpm install failed: run it by hand before committing."
fi

exit 0
