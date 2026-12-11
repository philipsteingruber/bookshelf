# Working in a worktree

Setup for an agent in a fresh clone or git worktree. Agent worktrees live under `.claude/worktrees/`, which ESLint and Vitest already exclude.

## Setup

1. **Check the base.** `master` is the only long-lived branch. Run `pnpm check:base` (or `pnpm check:base origin/<integration-branch>`): it fetches origin and prints `OK` or `STALE`. On `STALE` with no commits of your own yet, `git reset --hard origin/master` (or onto the integration branch your brief names). Worktrees often start on a stale commit.
2. **Install.** `pnpm install --frozen-lockfile`. Postinstall runs `prisma generate`, which needs no `.env` and no `DATABASE_URL`.
3. **Regenerate after schema edits.** After changing `prisma/schema.prisma`, run `pnpm exec prisma generate`.

Done when install exits 0 and `src/generated/prisma` exists.

## Running checks

Before each commit, run `pnpm test`, `pnpm exec tsc --noEmit` and `pnpm lint`. The pre-commit hook runs tsc and lint-staged (ESLint, Prettier, related Vitest tests); when it fails, read `.husky/logs/`. Commit with hooks enabled.

Code that imports `src/env.ts` validates the environment at load time. Set `SKIP_ENV_VALIDATION=1` to load it without a real environment; Vitest mocks `@/env` with placeholder values in `vitest.setup.ts`.

## The database belongs to the maintainer

A worktree has no `.env`, and it stays that way. Leave `.env*` files unread.

- **Schema changes:** edit `prisma/schema.prisma` and regenerate the client. The maintainer runs `prisma db push`; see `docs/agents/schema-changes.md` for the rollout order.
- **Scripts:** the `scripts/` entry points (sync, backfill, cleanup, enrich, seed) run against a real database or the Calibre/CWA files. Write and test their pure logic in `scripts/lib/`; the maintainer runs the scripts.

Without `DATABASE_URL`, Prisma refuses `db push`, `migrate`, `db pull` and `studio` with "The datasource.url property is required". That error means the guardrail worked, not that setup is broken.

## Dev server and cleanup

- **Restart the dev server after a branch switch or merge** in the checkout it serves. Hydration errors and 500s on the first compile after a switch come from the stale `.next` cache, not from the code; `pnpm dev` clears it on start.
- **Removing a worktree on Windows:** `git worktree remove <path>` unregisters it but can leave the folder behind. Follow it with `rm -rf <path>`, then `git worktree prune`.

## Lockfile

Keep `pnpm-lock.yaml` diffs to the dependency you are adding. `pnpm install --frozen-lockfile` never rewrites it.
