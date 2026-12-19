# Working in a worktree

Setup for an agent in a fresh clone or git worktree. Agent worktrees live under `.claude/worktrees/`, which ESLint and Vitest already exclude.

## Setup

1. **Check the base.** `master` is the only long-lived branch. Before installing, check with git alone: `git fetch origin && git merge-base --is-ancestor origin/master HEAD && echo OK || echo STALE` (swap in `origin/<integration-branch>` if your brief names one). `pnpm check:base` does the same but needs `tsx`, so it only works after step 2. On `STALE` with no commits of your own yet, `git reset --hard origin/master` (or onto the integration branch). Worktrees often start on a stale commit.
2. **Install.** `pnpm install --frozen-lockfile`. Postinstall runs `prisma generate`, which needs no `.env` and no `DATABASE_URL`.
3. **Regenerate after schema edits.** After changing `prisma/schema.prisma`, run `pnpm exec prisma generate`.

Done when install exits 0 and `src/generated/prisma` exists.

## Running checks

While working, run only the tests for the files you touch: `pnpm exec vitest run <test file>`. Vitest does not type-check, so run `pnpm exec tsc --noEmit` once after any schema or type change and fix all fallout before going on.

The pre-commit hook runs tsc and lint-staged (ESLint, Prettier) but no tests, so commit straight after a green targeted run: don't run `pnpm test` or `pnpm lint` before each commit. Run the full `pnpm test` and `pnpm lint` once, after your last commit (or after merging the base branch in). The pre-push hook runs the full suite, so don't run `pnpm test` separately right before a push. When a hook fails, read `.husky/logs/`. Commit with hooks enabled.

Other agents often share the machine. Prefix every Vitest command with `VITEST_MAX_WORKERS=3` (`VITEST_MAX_WORKERS=3 pnpm test`, `VITEST_MAX_WORKERS=3 pnpm exec vitest run <file>`): Vitest's default pool fills every CPU thread, and several suites at once slow each other several times over.

Keep each shell call to one check, so it finishes in under three minutes; a longer call is moved to the background. When that happens, wait for its completion notice, never a fixed `sleep`: guessed sleeps overshoot by minutes.

Code that imports `src/env.ts` validates the environment at load time. Set `SKIP_ENV_VALIDATION=1` to load it without a real environment; Vitest mocks `@/env` with placeholder values in `vitest.setup.ts`.

## The database belongs to the maintainer

A worktree has no `.env`, and it stays that way. Leave `.env*` files unread.

- **Schema changes:** edit `prisma/schema.prisma` and regenerate the client. The maintainer runs `prisma db push`; see `docs/agents/schema-changes.md` for the rollout order.
- **Scripts:** the `scripts/` entry points (sync, backfill, cleanup, enrich, seed) run against a real database or the Calibre/CWA files. Write and test their logic in `scripts/lib/`; the maintainer runs the scripts.
- **Database tests are fine.** `*.db.test.ts` files run against an in-process Postgres (PGlite) that each test file creates and throws away. It needs no `.env` and never touches the real database. When to write one: `docs/agents/conventions.md`.

Without `DATABASE_URL`, Prisma refuses `db push`, `migrate`, `db pull` and `studio` with "The datasource.url property is required". That error means the guardrail worked, not that setup is broken.

## Dev server and cleanup

- **Restart the dev server after a branch switch or merge** in the checkout it serves. Hydration errors and 500s on the first compile after a switch come from the stale `.next` cache, not from the code; `pnpm dev` clears it on start.
- **Removing a worktree on Windows:** `git worktree remove <path>` unregisters it but can leave the folder behind. Follow it with `rm -rf <path>`, then `git worktree prune`.

## Lockfile

Keep `pnpm-lock.yaml` diffs to the dependency you are adding. `pnpm install --frozen-lockfile` never rewrites it.
