<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Bookshelf agent docs

Before starting any work in this repo, run `git pull` so you're on the latest changes. (In a fresh worktree, follow the base check in `docs/agents/worktrees.md` instead.)

- Writing or changing code: `docs/agents/conventions.md` (style, TDD, test structure, commits).
- Starting in a fresh clone or worktree, running tests or other checks, or about to touch the database or run a script: `docs/agents/worktrees.md`.
- Dropping a column or table: `docs/agents/schema-changes.md`.
- Changing the Calibre/CWA sync (`scripts/sync-calibre.ts`, `scripts/lib/calibre-*`): `docs/agents/calibre-sync.md`.
- Changing the Audiobookshelf sync (`scripts/sync-abs.ts`, `scripts/lib/abs-*`): `docs/agents/abs-sync.md`.
- Filing or reading issues: `docs/agents/issue-tracker.md`; triage labels: `docs/agents/triage-labels.md`.
- Naming domain concepts or exploring an area: `docs/agents/domain.md` (`GLOSSARY.md`, `docs/adr/`).
