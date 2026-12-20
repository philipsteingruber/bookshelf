import { del } from "@vercel/blob";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestDatabase, type TestDatabase } from "@/lib/test-database";
import { seedBook, seedUser } from "@/lib/test-utils";

import { deleteBookWithCleanup } from "./book-delete";

vi.mock("@vercel/blob", () => ({ del: vi.fn() }));

const BLOB_COVER = "https://abc.public.blob.vercel-storage.com/covers/1";

describe("deleteBookWithCleanup", () => {
  let db: TestDatabase;
  beforeAll(async () => {
    db = await createTestDatabase();
  });
  beforeEach(async () => {
    await db.reset();
    vi.mocked(del).mockReset();
  });
  afterAll(async () => {
    await db.close();
  });

  it("deletes the book", async () => {
    const user = await seedUser(db.prisma);
    const book = await seedBook(db.prisma, user.id);

    await deleteBookWithCleanup(db.prisma, book.id);

    expect(await db.prisma.book.count()).toBe(0);
  });

  it("deletes the series the book leaves empty", async () => {
    const user = await seedUser(db.prisma);
    const series = await db.prisma.series.create({
      data: { name: "Saltmarch", nameSort: "saltmarch", userId: user.id },
    });
    const book = await seedBook(db.prisma, user.id, { seriesId: series.id, seriesIndex: 1 });

    await deleteBookWithCleanup(db.prisma, book.id);

    expect(await db.prisma.series.count()).toBe(0);
  });

  it("deletes the authors the book leaves without books", async () => {
    const user = await seedUser(db.prisma);
    const book = await seedBook(db.prisma, user.id);
    const author = await db.prisma.author.create({ data: { name: "Ada Marsh", sort: "Marsh, Ada", userId: user.id } });
    await db.prisma.bookAuthor.create({ data: { bookId: book.id, authorId: author.id, order: 0 } });

    await deleteBookWithCleanup(db.prisma, book.id);

    expect(await db.prisma.author.count()).toBe(0);
  });

  it("deletes the book's Blob cover", async () => {
    const user = await seedUser(db.prisma);
    const book = await seedBook(db.prisma, user.id, { coverUrl: BLOB_COVER });

    await deleteBookWithCleanup(db.prisma, book.id);

    expect(del).toHaveBeenCalledWith(BLOB_COVER);
  });

  it("leaves a cover hosted elsewhere alone", async () => {
    const user = await seedUser(db.prisma);
    const book = await seedBook(db.prisma, user.id, { coverUrl: "https://covers.example.com/1.jpg" });

    expect(await deleteBookWithCleanup(db.prisma, book.id)).toBeNull();
  });

  it("returns a failed cover deletion instead of throwing", async () => {
    const user = await seedUser(db.prisma);
    const book = await seedBook(db.prisma, user.id, { coverUrl: BLOB_COVER });
    const failure = new Error("blob store down");
    vi.mocked(del).mockRejectedValueOnce(failure);

    expect(await deleteBookWithCleanup(db.prisma, book.id)).toEqual({ url: BLOB_COVER, error: failure });
  });
});
