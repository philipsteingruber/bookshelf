import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestDatabase, type TestDatabase } from "@/lib/test-database";

import { applyStatusUpdates } from "./abs-sync-apply";
import type { AbsBookSync } from "./abs-sync-reader";
import type { AbsStatusUpdate, BookshelfBookForAbs } from "./abs-sync-results";

describe("applyStatusUpdates", () => {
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

  async function seedBook(): Promise<BookshelfBookForAbs> {
    const user = await db.prisma.user.create({ data: { clerkId: "c1", name: "A", email: "a@example.com" } });
    const row = await db.prisma.book.create({
      data: {
        title: "Tide 1",
        titleSort: "Tide 1",
        author: "Ada Marsh",
        authorSort: "Marsh, Ada",
        userId: user.id,
        status: "TO_READ",
      },
    });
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
      isbn: null,
    };
  }

  function update(
    bookshelfBook: BookshelfBookForAbs,
    changes: Pick<AbsStatusUpdate, "newStatus" | "newStartedAt" | "newFinishedAt">,
  ): AbsStatusUpdate {
    const absBook: AbsBookSync = {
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
    const book = await seedBook();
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
    const book = await seedBook();
    const startedAt = new Date("2026-01-01T00:00:00Z");
    await db.prisma.book.update({ where: { id: book.id }, data: { startedAt } });

    await applyStatusUpdates(db.prisma, [
      update(book, { newStatus: "READING", newStartedAt: null, newFinishedAt: null }),
    ]);

    const row = await db.prisma.book.findUniqueOrThrow({ where: { id: book.id } });
    expect(row).toMatchObject({ status: "READING", startedAt });
  });

  it("updates the other books when one book can't be updated", async () => {
    const book = await seedBook();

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
