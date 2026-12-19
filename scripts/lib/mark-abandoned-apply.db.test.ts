import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { Book } from "@/generated/prisma/client";
import { createTestDatabase, type TestDatabase } from "@/lib/test-database";
import { createDatabaseCaller, seedBook } from "@/lib/test-utils";
import { bookRouter } from "@/trpc/routers/book";

import { applyAbandonments } from "./mark-abandoned-apply";

describe("applyAbandonments against a real database", () => {
  let db: TestDatabase;
  beforeAll(async () => {
    db = await createTestDatabase();
  });
  beforeEach(async () => {
    await db.reset();
  });
  afterAll(async () => {
    await db.close();
  });

  const startedAt = new Date("2026-01-01T00:00:00Z");
  const markedAt = new Date("2026-03-01T00:00:00Z");

  // Two identical users each own one READING book with the same history, so the router can act on one
  // and the script's apply step on the other.
  async function seedReadingBook(userId: string, title: string, progress: number): Promise<Book> {
    const book = await seedBook(db.prisma, userId, {
      title,
      titleSort: title,
      status: "READING",
      progress,
      startedAt,
    });
    await db.prisma.readingProgress.createMany({
      data: [
        { bookId: book.id, userId, progress: 0, kind: "PROGRESS", createdAt: new Date("2026-01-01T00:00:00Z") },
        { bookId: book.id, userId, progress: 40, kind: "RESTART", createdAt: new Date("2026-01-05T00:00:00Z") },
        { bookId: book.id, userId, progress, kind: "PROGRESS", createdAt: new Date("2026-01-10T00:00:00Z") },
        { bookId: book.id, userId, progress: 30, kind: "ABANDONMENT", createdAt: new Date("2025-06-01T00:00:00Z") },
      ],
    });
    return book;
  }

  type HistoryRow = { progress: number; kind: string; createdAt: Date };
  type BookFields = Pick<Book, "status" | "progress" | "startedAt" | "finishedAt" | "resetAt">;

  async function historyOf(bookId: number): Promise<HistoryRow[]> {
    const rows = await db.prisma.readingProgress.findMany({ where: { bookId }, orderBy: { createdAt: "asc" } });
    return rows.map(({ progress, kind, createdAt }) => ({ progress, kind, createdAt }));
  }

  async function bookFields(bookId: number): Promise<BookFields> {
    const {
      status,
      progress,
      startedAt: started,
      finishedAt,
      resetAt,
    } = await db.prisma.book.findUniqueOrThrow({
      where: { id: bookId },
    });
    return { status, progress, startedAt: started, finishedAt, resetAt };
  }

  async function setUp(): Promise<{
    caller: Awaited<ReturnType<typeof createDatabaseCaller<typeof bookRouter>>>["caller"];
    routerUser: { id: string };
    scriptUser: { id: string };
  }> {
    const { caller, user: routerUser } = await createDatabaseCaller(bookRouter, db.prisma, { clerkId: "clerk-router" });
    const { user: scriptUser } = await createDatabaseCaller(bookRouter, db.prisma, { clerkId: "clerk-script" });
    return { caller, routerUser, scriptUser };
  }

  type Seeded = Awaited<ReturnType<typeof setUp>>;

  // Moves one of two identical books through the router and the other through the script's apply step.
  async function resetBothWays(): Promise<{ viaRouter: Book; viaScript: Book }> {
    const { caller, routerUser, scriptUser }: Seeded = await setUp();
    const viaRouter = await seedReadingBook(routerUser.id, "Tide One", 3);
    const viaScript = await seedReadingBook(scriptUser.id, "Tide One", 3);
    await caller.updateReadingStatus({ bookId: viaRouter.id, newStatus: "TO_READ" });
    await applyAbandonments(db.prisma, { dnfTargets: [], resetTargets: [viaScript] }, markedAt);
    return { viaRouter, viaScript };
  }

  async function dnfBothWays(): Promise<{ viaRouter: Book; viaScript: Book }> {
    const { caller, routerUser, scriptUser }: Seeded = await setUp();
    const viaRouter = await seedReadingBook(routerUser.id, "Tide One", 60);
    const viaScript = await seedReadingBook(scriptUser.id, "Tide One", 60);
    await caller.updateReadingStatus({ bookId: viaRouter.id, newStatus: "DNF" });
    await applyAbandonments(db.prisma, { dnfTargets: [viaScript], resetTargets: [] }, markedAt);
    return { viaRouter, viaScript };
  }

  describe("reset", () => {
    it("leaves the history rows the router leaves when a book moves to To Read", async () => {
      const { viaRouter, viaScript } = await resetBothWays();

      expect(await historyOf(viaScript.id)).toEqual(await historyOf(viaRouter.id));
    });

    it("leaves the book fields the router leaves when a book moves to To Read, apart from the reset date", async () => {
      const { viaRouter, viaScript } = await resetBothWays();

      const { resetAt: _scriptResetAt, ...scriptFields } = await bookFields(viaScript.id);
      const { resetAt: _routerResetAt, ...routerFields } = await bookFields(viaRouter.id);
      expect(scriptFields).toEqual(routerFields);
    });

    it("stamps the reset date as the router does", async () => {
      const { viaRouter, viaScript } = await resetBothWays();

      expect((await bookFields(viaScript.id)).resetAt).toBeInstanceOf(Date);
      expect((await bookFields(viaRouter.id)).resetAt).toBeInstanceOf(Date);
    });
  });

  describe("DNF", () => {
    const withoutDates = (rows: HistoryRow[]): Pick<HistoryRow, "progress" | "kind">[] =>
      rows.map(({ progress, kind }) => ({ progress, kind }));

    it("records the Abandonment entry the router records, apart from the date", async () => {
      const { viaRouter, viaScript } = await dnfBothWays();

      expect(withoutDates(await historyOf(viaScript.id))).toEqual(withoutDates(await historyOf(viaRouter.id)));
    });

    it("leaves the book fields the router leaves when a book is marked DNF", async () => {
      const { viaRouter, viaScript } = await dnfBothWays();

      expect(await bookFields(viaScript.id)).toEqual(await bookFields(viaRouter.id));
    });

    it("dates the Abandonment entry to the run", async () => {
      const { scriptUser } = await setUp();
      const book = await seedReadingBook(scriptUser.id, "Tide One", 60);

      await applyAbandonments(db.prisma, { dnfTargets: [book], resetTargets: [] }, markedAt);

      const entries = await db.prisma.readingProgress.findMany({ where: { bookId: book.id, createdAt: markedAt } });
      expect(entries.map((entry) => entry.kind)).toEqual(["ABANDONMENT"]);
    });
  });
});
