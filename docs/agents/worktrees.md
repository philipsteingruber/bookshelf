# Working in a worktree

Setup for an agent in a fresh clone or git worktree. Agent worktrees live under `.claude/worktrees/`, which ESLint and Vitest already exclude.

## Setup

1. **Check the base.** `master` is the only long-lived branch. Run `git fetch origin`, then confirm your branch contains it: `git merge-base --is-ancestor origin/master HEAD`. If that fails and you have no commits of your own yet, `git reset --hard origin/master` (or onto the integration branch your brief names). Worktrees often start on a stale commit.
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

## Lockfile

Keep `pnpm-lock.yaml` diffs to the dependency you are adding. `pnpm install --frozen-lockfile` never rewrites it.
