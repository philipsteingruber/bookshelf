import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { Book, ReadingProgress, User } from "@/generated/prisma/client";
import type { ReadStatus } from "@/generated/prisma/enums";
import { ReadingProgressKind } from "@/generated/prisma/enums";
import { createTestDatabase, type TestDatabase } from "@/lib/test-database";
import { createDatabaseCaller, seedBook } from "@/lib/test-utils";

import { bookRouter } from "./book";
import { readingProgressRouter } from "./reading-progress";

type Kind = (typeof ReadingProgressKind)[keyof typeof ReadingProgressKind];
type ProgressCaller = ReturnType<(typeof readingProgressRouter)["createCaller"]>;
type BookCaller = ReturnType<(typeof bookRouter)["createCaller"]>;
interface SetUp {
  caller: BookCaller;
  user: User;
  book: Book;
  addEntry: (kind: Kind, entryProgress: number) => Promise<ReadingProgress>;
  entryKinds: () => Promise<Kind[]>;
}

describe("a book's reading history against a real database", () => {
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

  async function setUp(status: ReadStatus, progress: number): Promise<SetUp> {
    const { caller, user } = await createDatabaseCaller(bookRouter, db.prisma);
    const book = await seedBook(db.prisma, user.id, { pageCount: 100, status, progress });
    const addEntry = (kind: Kind, entryProgress: number): Promise<ReadingProgress> =>
      db.prisma.readingProgress.create({
        data: { bookId: book.id, userId: user.id, kind, progress: entryProgress },
      });
    const entryKinds = async (): Promise<Kind[]> =>
      (await db.prisma.readingProgress.findMany({ where: { bookId: book.id }, orderBy: { createdAt: "asc" } })).map(
        (entry) => entry.kind,
      );
    return { caller, user, book, addEntry, entryKinds };
  }

  describe("moving a book to To Read or Read Next", () => {
    it.each(["TO_READ", "READ_NEXT"] as const)("keeps its Abandonments when it moves to %s", async (newStatus) => {
      const { caller, book, addEntry, entryKinds } = await setUp("DNF", 40);
      await addEntry("ABANDONMENT", 40);

      await caller.updateReadingStatus({ bookId: book.id, newStatus });

      expect(await entryKinds()).toEqual(["ABANDONMENT"]);
    });

    it.each(["TO_READ", "READ_NEXT"] as const)(
      "erases its progress entries and Restarts when it moves to %s",
      async (newStatus) => {
        const { caller, book, addEntry, entryKinds } = await setUp("READING", 30);
        await addEntry("PROGRESS", 20);
        await addEntry("RESTART", 0);
        await addEntry("PROGRESS", 30);

        await caller.updateReadingStatus({ bookId: book.id, newStatus });

        expect(await entryKinds()).toEqual([]);
      },
    );

    it("leaves another book's entries alone", async () => {
      const { caller, book, user, addEntry } = await setUp("READING", 30);
      const other = await seedBook(db.prisma, user.id, { title: "Tide Two", titleSort: "tide two" });
      await db.prisma.readingProgress.create({ data: { bookId: other.id, userId: user.id, progress: 10 } });
      await addEntry("PROGRESS", 30);

      await caller.updateReadingStatus({ bookId: book.id, newStatus: "TO_READ" });

      expect(await db.prisma.readingProgress.count({ where: { bookId: other.id } })).toBe(1);
    });

    it("keeps only the Abandonment when it holds one entry of every kind", async () => {
      const { caller, book, addEntry, entryKinds } = await setUp("READING", 30);
      for (const kind of Object.values(ReadingProgressKind)) {
        await addEntry(kind, 30);
      }

      await caller.updateReadingStatus({ bookId: book.id, newStatus: "TO_READ" });

      expect(await entryKinds()).toEqual(["ABANDONMENT"]);
    });
  });

  describe("restartBook", () => {
    it("keeps every earlier entry of a DNF book", async () => {
      const { caller, book, addEntry, entryKinds } = await setUp("DNF", 60);
      await addEntry("PROGRESS", 60);
      await addEntry("ABANDONMENT", 60);

      await caller.restartBook({ bookId: book.id });

      expect(await entryKinds()).toEqual(["PROGRESS", "ABANDONMENT", "RESTART"]);
    });

    it("keeps every earlier progress value of a Reading book", async () => {
      const { caller, book, addEntry } = await setUp("READING", 60);
      await addEntry("PROGRESS", 20);
      await addEntry("PROGRESS", 60);

      await caller.restartBook({ bookId: book.id });

      const progress = await db.prisma.readingProgress.findMany({
        where: { bookId: book.id, kind: "PROGRESS" },
        orderBy: { progress: "asc" },
      });
      expect(progress.map((entry) => entry.progress)).toEqual([20, 60]);
    });

    it("records one Restart entry carrying zero progress", async () => {
      const { caller, book } = await setUp("READING", 60);

      await caller.restartBook({ bookId: book.id });

      const restarts = await db.prisma.readingProgress.findMany({ where: { bookId: book.id, kind: "RESTART" } });
      expect(restarts.map((entry) => entry.progress)).toEqual([0]);
    });

    it("leaves a restarted book Reading at zero progress", async () => {
      const { caller, book } = await setUp("DNF", 60);

      await caller.restartBook({ bookId: book.id });

      const stored = await db.prisma.book.findUniqueOrThrow({ where: { id: book.id } });
      expect({ status: stored.status, progress: stored.progress }).toEqual({ status: "READING", progress: 0 });
    });

    it("dates the book's start to the Restart entry", async () => {
      const { caller, book } = await setUp("READING", 60);

      await caller.restartBook({ bookId: book.id });

      const stored = await db.prisma.book.findUniqueOrThrow({ where: { id: book.id } });
      const restart = await db.prisma.readingProgress.findFirstOrThrow({ where: { bookId: book.id, kind: "RESTART" } });
      expect(stored.startedAt).toEqual(restart.createdAt);
    });

    it("writes nothing when the book is Read", async () => {
      const { caller, book, entryKinds } = await setUp("READ", 100);

      await caller.restartBook({ bookId: book.id }).catch(() => undefined);

      expect(await entryKinds()).toEqual([]);
    });
  });

  describe("createReadingProgressInstance", () => {
    it("stores the entry with the new progress", async () => {
      const { progressCaller, book, user } = await setUpForProgress();

      await progressCaller.createReadingProgressInstance({ bookId: book.id, newProgress: 40 });

      const entries = await db.prisma.readingProgress.findMany({ where: { bookId: book.id, userId: user.id } });
      expect(entries.map((entry) => entry.progress)).toEqual([40]);
    });

    it("sets the book's progress to the new progress", async () => {
      const { progressCaller, book } = await setUpForProgress();

      await progressCaller.createReadingProgressInstance({ bookId: book.id, newProgress: 40 });

      const stored = await db.prisma.book.findUniqueOrThrow({ where: { id: book.id } });
      expect(stored.progress).toBe(40);
    });

    describe("when the book update fails after the entry was written", () => {
      // Postgres refuses the book update for this progress, once the entry insert has already succeeded.
      async function capBookProgressBelowForty(): Promise<void> {
        await db.prisma.$executeRawUnsafe(
          `ALTER TABLE "Book" ADD CONSTRAINT "book_progress_cap" CHECK (progress < 40)`,
        );
      }

      afterEach(async () => {
        await db.prisma.$executeRawUnsafe(`ALTER TABLE "Book" DROP CONSTRAINT IF EXISTS "book_progress_cap"`);
      });

      it("writes no entry", async () => {
        const { progressCaller, book } = await setUpForProgress();
        await capBookProgressBelowForty();

        await progressCaller.createReadingProgressInstance({ bookId: book.id, newProgress: 40 }).catch(() => undefined);

        expect(await db.prisma.readingProgress.count({ where: { bookId: book.id } })).toBe(0);
      });

      it("leaves the book's progress unchanged", async () => {
        const { progressCaller, book } = await setUpForProgress();
        await capBookProgressBelowForty();

        await progressCaller.createReadingProgressInstance({ bookId: book.id, newProgress: 40 }).catch(() => undefined);

        const stored = await db.prisma.book.findUniqueOrThrow({ where: { id: book.id } });
        expect(stored.progress).toBe(10);
      });
    });

    async function setUpForProgress(): Promise<{ progressCaller: ProgressCaller; book: Book; user: User }> {
      const { caller: progressCaller, user } = await createDatabaseCaller(readingProgressRouter, db.prisma);
      const book = await seedBook(db.prisma, user.id, { pageCount: 100, status: "READING", progress: 10 });
      return { progressCaller, book, user };
    }
  });
});
