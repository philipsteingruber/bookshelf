# Project conventions

Bookshelf is a book tracking app: Next.js, tRPC, Prisma (Postgres), Clerk. Data model: `prisma/schema.prisma`. Vocabulary: `GLOSSARY.md`. Decisions: `docs/adr/`.

## Code style

Prettier (config in `.prettierrc`) and ESLint run on commit; formatting is settled by them.

- TypeScript with no explicit `any`.
- Double quotes, 2-space indentation.
- Functional React components. Compute values during render, run logic in event handlers, and reset component state with `key`; an effect is the last resort, with a reason it is needed.
- UI uses ShadCN components (`src/components/ui/`) wherever one fits; add a missing one with `pnpm dlx shadcn@latest add <name>`. If `shadcn add` installs an npm package named `cn` or rewrites imports to it, revert that and import `cn` from `@/lib/utils`.
- Every page starts in its `page.tsx`, named after the page (`LibraryPage`, not `Page`). A component goes in the folder of the page that uses it (`src/components/library/`), and moves to `src/components/shared/` once a second page needs it. The exceptions are `layout/` (app shell), `settings/` (dialogs opened from the app header) and `book-form/` (the create and edit pages). File names match the component: `StatCard` is in `stat-card.tsx`.
- Layouts stay usable from phone to desktop widths.
- Errors are handled where they occur: tRPC procedures throw `TRPCError`, scripts report and exit non-zero.
- pnpm only. Check `package.json` before adding a dependency; new dependencies are welcome when they improve the project.

## Simplicity

Build the smallest design that meets the requirement; every extra rule, column or module is a cost paid again at each later change. Reviews check for these as findings, not style nits:

- **Requirements that don't earn their cost.** For each rule, schema change or rollout step, name the cheaper variant that meets the core user story. When the cheaper variant loses only an edge case, prefer it, or say why the edge case matters.
- **Speculative paths.** No fallbacks for data that can't exist (rows "recorded before a field existed" when the field ships in the same change), parameters only tests use, or exported helpers with one internal caller.
- **Knowledge in one place.** One module owns a concept. Enum values and their meaning are decided in that module (prefer an exhaustive `Record<Enum, ...>`), not repeated as string literals across callers, and one rule is computed one way.
- **Defaults that change results.** A parameter whose default silently gives a different answer (`books = []` changing a total) is required instead.
- **Comments state what is, not how it got there.** No narration of review rounds or earlier versions; ADRs hold decisions, not history.
- **Tests assert outcomes.** A test that pins a Prisma `where` shape means the logic lives in the query: move it into a pure function and test that.

## Test-driven development

All new logic is test-driven: **red, green, refactor**.

1. **Red**: write the test first and run it. It fails on the assertion, not on a compile error or missing import.
2. **Green**: write the minimum code that passes.
3. **Refactor**: clean up with the tests green throughout.

Commit at each green step rather than batching commits at the end: the pre-commit hook re-checks the tree, so a run of commits after a full suite repeats work that just passed. Which checks to run when: `docs/agents/worktrees.md`.

Design for testability first. When a function cannot be imported without side effects (network, DB writes, `process.exit`, Docker), extract its pure logic:

- Script entry points (`main()`) stay untested; their logic lives in `scripts/lib/` and is tested there.
- Pure functions (data transformation, parsing, status derivation, normalisation) are the primary test target and need no mocking.
- A function that needs more than one or two mocked dependencies is doing too much: split it.
- Side effects (SQLite, Prisma, HTTP APIs, filesystem, container start/stop) sit at the outer layer. The exception is Prisma writes whose behaviour depends on Postgres itself: they live in `scripts/lib/` too, take the client as a parameter, and get a database test (below).

Test: status and outcome derivation, parsing and normalisation, validation rules (ISBN format, composite keys).

Leave untested: `main()` and anything calling `process.exit`; external API calls (OpenLibrary, Google Books, Claude); plain JSON round-trips; one-line wrappers over a library.

**Database tests.** When the behaviour depends on Postgres itself (a unique constraint, a cascade, transaction boundaries, the order writes land in), test it against a real database instead of mocking Prisma. Name the file `*.db.test.ts`: it runs in the `db` Vitest project, which gives each file its own in-process Postgres (PGlite) with the full schema. Create it with `createTestDatabase()` from `@/lib/test-database` in `beforeAll`, call `reset()` in `beforeEach` and `close()` in `afterAll`. The code under test takes the Prisma client as a parameter. The client uses a single connection (`max: 1`): pglite-socket serves one client at a time, so queries run serially and a database test cannot catch concurrency bugs (races, lock waits, deadlocks). The same connection turns a call on the outer client inside an open `$transaction` into a hang: a database test that times out instead of failing usually means code used `db` where it should use `tx`. Everything else stays a pure unit test: a database test costs about a second per file.

To test a tRPC router against the same database, use `createDatabaseCaller(router, db.prisma)` from `@/lib/test-utils`. It seeds a user, signs the caller in as that user (mock logger) and returns `{ caller, user }`; pass a different `clerkId` for a second user. Assert on rows read back through `db.prisma`, not on Prisma calls. Example: `src/trpc/routers/book.db.test.ts`.

### Test structure

- Co-located: `foo.ts` gets `foo.test.ts`. One `describe` per function or module.
- One behaviour per test. A name containing "and" is two tests.
- Names read as a sentence after "it" and state the behaviour and outcome: `it("draws all remaining cards when the deck is smaller than the count")`. Name the mechanic, not a constant's current value, and leave out "should", "correctly" and "properly".
- Router tests use `createMockCaller` and the factories in `@/lib/test-utils`.
- Tests run in plain Node unless they are in the `dom` project in `vitest.config.ts`: component and hook `.tsx` tests, plus a short list of named `.ts` files. A new `.ts` test that uses `document`, `window` or `localStorage` fails with "is not defined" until it is added to that list.
- A test for a fix goes red when the fix is reverted, and its setup reaches the failure through behaviour the code is meant to have. Check it by breaking the fix; a test that stays green tests nothing, even when the ticket's test plan asked for it, so report it instead of keeping it.
- Deleting a test names its survivor: the remaining test that goes red on the same bug. In review, any deleted test the ticket did not list gets checked by breaking the code it covered and confirming a survivor fails.

## Fixing errors

Fix a pattern everywhere, not just the instance in front of you: grep for every occurrence of the failing pattern and for every caller of a changed utility or type, and fix them in one pass. Pre-commit and pre-push failures are logged in `.husky/logs/`.

## Commits

Conventional commit messages, referencing the issue (`Refs #n` or `Closes #n`). Each commit is one logical change; split at file boundaries.

Only docs-only commits (Markdown such as `GLOSSARY.md`, ADRs, `docs/`, `.out-of-scope/`) may be pushed straight to `master`. Everything else goes through a branch and a PR, because a direct push skips the required "Typecheck, lint, test & build" check.
