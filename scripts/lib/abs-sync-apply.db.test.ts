import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { Book, User } from "@/generated/prisma/client";
import type { ReadStatus } from "@/generated/prisma/enums";
import { createTestDatabase, type TestDatabase } from "@/lib/test-database";
import { seedBook, seedUser } from "@/lib/test-utils";

import { applyAbsResults, applyStatusUpdates } from "./abs-sync-apply";
import type { AbsBookSync } from "./abs-sync-reader";
import {
  computeAbsResults,
  type AbsStatusUpdate,
  type AbsSyncResults,
  type BookshelfBookForAbs,
} from "./abs-sync-results";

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

describe("applyAbsResults", () => {
  const syncedAt = new Date("2026-02-01T00:00:00Z");

  /** A book at 10% whose last stored ABS position is 10%, and what the sync makes of ABS reporting `percent`. */
  async function seedSync(
    percent: number,
    status: ReadStatus = "TO_READ",
    kind: AbsBookSync["kind"] = "audiobook",
  ): Promise<{ user: User; row: Book; results: AbsSyncResults; reload: () => Promise<Book> }> {
    const user = await seedUser(db.prisma);
    const row = await seedBook(db.prisma, user.id, {
      status,
      progress: 10,
      absProgress: 10,
      updatedAt: new Date("2026-01-01T00:00:00Z"),
    });
    const results = computeAbsResults(
      [
        {
          kind,
          absLibraryItemId: "li_1",
          title: row.title,
          author: row.author,
          isbn: null,
          progressPercent: percent,
          isFinished: false,
          startedAt: null,
          finishedAt: null,
          progressUpdatedAt: syncedAt,
        },
      ],
      [{ ...row, abandonedAt: null, restartedAt: null }],
    );
    return { user, row, results, reload: () => db.prisma.book.findUniqueOrThrow({ where: { id: row.id } }) };
  }

  it("stores the position of a book that moved on", async () => {
    const { user, results, reload } = await seedSync(40);

    await applyAbsResults(db.prisma, results, user.id);

    expect(await reload()).toMatchObject({ absProgress: 40 });
  });

  it("moves the book to an ebook's position without touching the remembered audiobook position", async () => {
    const { user, results, reload } = await seedSync(40.3, "READING", "ebook");

    await applyAbsResults(db.prisma, results, user.id);

    expect(await reload()).toMatchObject({ progress: 40.3, absProgress: 10 });
  });

  // Clearing DNF needs more progress than Bookshelf has, so logging it here
  // would leave the next run nothing to clear the DNF with.
  it("logs no progress for a book whose status update failed", async () => {
    const { results, user, reload } = await seedSync(40);
    try {
      await db.prisma.$executeRawUnsafe(
        `ALTER TABLE "Book" ADD CONSTRAINT "book_never_reading" CHECK (status <> 'READING')`,
      );

      await applyAbsResults(db.prisma, results, user.id);

      expect((await reload()).progress).toBe(10);
    } finally {
      await db.prisma.$executeRawUnsafe(`ALTER TABLE "Book" DROP CONSTRAINT IF EXISTS "book_never_reading"`);
    }
  });

  it("leaves updatedAt alone when only the remembered position changes", async () => {
    const { user, row, results, reload } = await seedSync(5, "READING");

    await applyAbsResults(db.prisma, results, user.id);

    expect(await reload()).toMatchObject({ absProgress: 5, updatedAt: row.updatedAt });
  });

  it("keeps the remembered position when logging the progress fails", async () => {
    const { results, reload } = await seedSync(40);

    const { progressErrors } = await applyAbsResults(db.prisma, results, "no-such-user");

    expect(progressErrors).toHaveLength(1);
    expect((await reload()).absProgress).toBe(10);
  });

  it("keeps the remembered position when the status update fails", async () => {
    const { user, results, reload } = await seedSync(40);
    try {
      await db.prisma.$executeRawUnsafe(
        `ALTER TABLE "Book" ADD CONSTRAINT "book_never_reading" CHECK (status <> 'READING')`,
      );

      const { statusErrors } = await applyAbsResults(db.prisma, results, user.id);

      expect(statusErrors).toHaveLength(1);
      expect((await reload()).absProgress).toBe(10);
    } finally {
      await db.prisma.$executeRawUnsafe(`ALTER TABLE "Book" DROP CONSTRAINT IF EXISTS "book_never_reading"`);
    }
  });
});

describe("applyStatusUpdates", () => {
  async function seedAbsBook(): Promise<BookshelfBookForAbs> {
    const user = await seedUser(db.prisma);
    const row = await seedBook(db.prisma, user.id, { status: "TO_READ" });
    return {
      id: row.id,
      title: row.title,
      author: row.author,
      status: row.status,
      progress: row.progress,
      startedAt: null,
      finishedAt: null,
      abandonedAt: null,
      resetAt: null,
      restartedAt: null,
      absProgress: null,
      isbn: null,
      absItemId: null,
    };
  }

  function update(
    bookshelfBook: BookshelfBookForAbs,
    changes: Pick<AbsStatusUpdate, "newStatus" | "newStartedAt" | "newFinishedAt">,
  ): AbsStatusUpdate {
    const absBook: AbsBookSync = {
      kind: "audiobook",
      absLibraryItemId: "li_1",
      title: bookshelfBook.title,
      author: bookshelfBook.author,
      isbn: null,
      progressPercent: 100,
      isFinished: true,
      startedAt: null,
      finishedAt: null,
      progressUpdatedAt: new Date("2026-02-01T00:00:00Z"),
    };
    return { absBook, bookshelfBook, ...changes };
  }

  it("writes the status with the dates the sync reports", async () => {
    const book = await seedAbsBook();
    const startedAt = new Date("2026-01-01T00:00:00Z");
    const finishedAt = new Date("2026-02-01T00:00:00Z");

    const errors = await applyStatusUpdates(db.prisma, [
      update(book, { newStatus: "READ", newStartedAt: startedAt, newFinishedAt: finishedAt }),
    ]);

    expect(errors).toEqual([]);
    const row = await db.prisma.book.findUniqueOrThrow({ where: { id: book.id } });
    expect(row).toMatchObject({ status: "READ", startedAt, finishedAt, title: "Tide 1" });
  });

  it("keeps a date the sync doesn't report", async () => {
    const book = await seedAbsBook();
    const startedAt = new Date("2026-01-01T00:00:00Z");
    await db.prisma.book.update({ where: { id: book.id }, data: { startedAt } });

    await applyStatusUpdates(db.prisma, [
      update(book, { newStatus: "READING", newStartedAt: null, newFinishedAt: null }),
    ]);

    const row = await db.prisma.book.findUniqueOrThrow({ where: { id: book.id } });
    expect(row).toMatchObject({ status: "READING", startedAt });
  });

  it("updates the other books when one book can't be updated", async () => {
    const book = await seedAbsBook();

    const errors = await applyStatusUpdates(db.prisma, [
      update(
        { ...book, id: book.id + 999, title: "Missing" },
        { newStatus: "READ", newStartedAt: null, newFinishedAt: null },
      ),
      update(book, { newStatus: "READ", newStartedAt: null, newFinishedAt: null }),
    ]);

    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("Missing");
    const row = await db.prisma.book.findUniqueOrThrow({ where: { id: book.id } });
    expect(row.status).toBe("READ");
  });
});
