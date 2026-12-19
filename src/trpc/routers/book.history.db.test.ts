import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { Book, ReadingProgress, User } from "@/generated/prisma/client";
import type { ReadStatus } from "@/generated/prisma/enums";
import { ReadingProgressKind } from "@/generated/prisma/enums";
import { isErasedByReset } from "@/lib/reading/progress-kind";
import { createTestDatabase, type TestDatabase } from "@/lib/test-database";
import { createDatabaseCaller } from "@/lib/test-utils";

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
    const book = await db.prisma.book.create({
      data: {
        userId: user.id,
        title: "Tide One",
        titleSort: "tide one",
        author: "Ada Marsh",
        authorSort: "marsh, ada",
        pageCount: 100,
        status,
        progress,
      },
    });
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
      const other = await db.prisma.book.create({
        data: {
          userId: user.id,
          title: "Tide Two",
          titleSort: "tide two",
          author: "Ada Marsh",
          authorSort: "marsh, ada",
        },
      });
      await db.prisma.readingProgress.create({ data: { bookId: other.id, userId: user.id, progress: 10 } });
      await addEntry("PROGRESS", 30);

      await caller.updateReadingStatus({ bookId: book.id, newStatus: "TO_READ" });

      expect(await db.prisma.readingProgress.count({ where: { bookId: other.id } })).toBe(1);
    });

    it("leaves exactly the kinds the in-memory rules say survive a reset", async () => {
      const { caller, book, addEntry, entryKinds } = await setUp("READING", 30);
      for (const kind of Object.values(ReadingProgressKind)) {
        await addEntry(kind, 30);
      }

      await caller.updateReadingStatus({ bookId: book.id, newStatus: "TO_READ" });

      const expected = Object.values(ReadingProgressKind).filter((kind) => !isErasedByReset({ kind }));
      expect((await entryKinds()).sort()).toEqual(expected.sort());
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
    it("writes the entry and the book's progress together", async () => {
      const { progressCaller, book, user } = await setUpForProgress();

      await progressCaller.createReadingProgressInstance({ bookId: book.id, newProgress: 40 });

      const stored = await db.prisma.book.findUniqueOrThrow({ where: { id: book.id } });
      const entries = await db.prisma.readingProgress.findMany({ where: { bookId: book.id, userId: user.id } });
      expect({ progress: stored.progress, entries: entries.map((entry) => entry.progress) }).toEqual({
        progress: 40,
        entries: [40],
      });
    });

    it("leaves the book's progress unchanged when the entry cannot be written", async () => {
      const { progressCaller, book } = await setUpForProgress();

      // Postgres refuses a NUL byte in text, so the entry write fails for real.
      await progressCaller
        .createReadingProgressInstance({ bookId: book.id, newProgress: 40, comments: "bad\u0000comment" })
        .catch(() => undefined);

      const stored = await db.prisma.book.findUniqueOrThrow({ where: { id: book.id } });
      expect(stored.progress).toBe(10);
    });

    it("writes no entry when the entry cannot be written", async () => {
      const { progressCaller, book } = await setUpForProgress();

      await progressCaller
        .createReadingProgressInstance({ bookId: book.id, newProgress: 40, comments: "bad\u0000comment" })
        .catch(() => undefined);

      expect(await db.prisma.readingProgress.count({ where: { bookId: book.id } })).toBe(0);
    });

    async function setUpForProgress(): Promise<{ progressCaller: ProgressCaller; book: Book; user: User }> {
      const { caller: progressCaller, user } = await createDatabaseCaller(readingProgressRouter, db.prisma);
      const book = await db.prisma.book.create({
        data: {
          userId: user.id,
          title: "Tide One",
          titleSort: "tide one",
          author: "Ada Marsh",
          authorSort: "marsh, ada",
          pageCount: 100,
          status: "READING",
          progress: 10,
        },
      });
      return { progressCaller, book, user };
    }
  });
});
