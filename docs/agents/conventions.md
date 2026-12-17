# Project conventions

Bookshelf is a book tracking app: Next.js, tRPC, Prisma (Postgres), Clerk. Data model: `prisma/schema.prisma`. Vocabulary: `GLOSSARY.md`. Decisions: `docs/adr/`.

## Code style

Prettier (config in `.prettierrc`) and ESLint run on commit; formatting is settled by them.

- TypeScript with no explicit `any`.
- Double quotes, 2-space indentation.
- Functional React components. Compute values during render, run logic in event handlers, and reset component state with `key`; an effect is the last resort, with a reason it is needed.
- UI uses ShadCN components (`src/components/ui/`) wherever one fits; add a missing one with `pnpm dlx shadcn@latest add <name>`. If `shadcn add` installs an npm package named `cn` or rewrites imports to it, revert that and import `cn` from `@/lib/utils`.
- Layouts stay usable from phone to desktop widths.
- Errors are handled where they occur: tRPC procedures throw `TRPCError`, scripts report and exit non-zero.
- pnpm only. Check `package.json` before adding a dependency; new dependencies are welcome when they improve the project.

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
- Side effects (SQLite, Prisma, HTTP APIs, filesystem, container start/stop) sit at the outer layer.

Test: status and outcome derivation, parsing and normalisation, validation rules (ISBN format, composite keys).

Leave untested: `main()` and anything calling `process.exit`; direct DB or API calls (SQLite, Prisma, OpenLibrary, Google Books, Claude); plain JSON round-trips; one-line wrappers over a library.

### Test structure

- Co-located: `foo.ts` gets `foo.test.ts`. One `describe` per function or module.
- One behaviour per test. A name containing "and" is two tests.
- Names read as a sentence after "it" and state the behaviour and outcome: `it("draws all remaining cards when the deck is smaller than the count")`. Name the mechanic, not a constant's current value, and leave out "should", "correctly" and "properly".
- Router tests use `createMockCaller` and the factories in `@/lib/test-utils`.
- Tests run in plain Node unless they are in the `dom` project in `vitest.config.ts`: component and hook `.tsx` tests, plus a short list of named `.ts` files. A new `.ts` test that uses `document`, `window` or `localStorage` fails with "is not defined" until it is added to that list.

## Fixing errors

Fix a pattern everywhere, not just the instance in front of you: grep for every occurrence of the failing pattern and for every caller of a changed utility or type, and fix them in one pass. Pre-commit and pre-push failures are logged in `.husky/logs/`.

## Commits

Conventional commit messages, referencing the issue (`Refs #n` or `Closes #n`). Each commit is one logical change; split at file boundaries.
