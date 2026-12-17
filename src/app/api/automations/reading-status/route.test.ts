// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PrismaClient } from "@/generated/prisma/client";
import { READING_ROW_WHERE, RESTART_WHERE } from "@/lib/reading/progress-kind";
import { createFakeBook, createFakeReadingProgressWithBook, createFakeUser, createMockDb } from "@/lib/test-utils";

import { GET } from "./route";

const { db, user } = vi.hoisted(() => ({
  db: { current: undefined as PrismaClient | undefined },
  user: { current: undefined as ReturnType<typeof createFakeUser> | undefined },
}));

vi.mock("@/lib/prisma", () => ({
  default: new Proxy({}, { get: (_target, property) => Reflect.get(db.current ?? {}, property) }),
}));

vi.mock("@/lib/automations/auth", () => ({
  resolveAutomationUser: async () => ({ ok: true, user: user.current }),
}));

const NOW = new Date("2026-03-10T12:00:00Z");

const privateBook = createFakeBook({
  id: 7,
  title: "Private Book",
  author: "Someone",
  pageCount: 200,
  status: "READING",
  progress: 10,
  privacyMode: "PRIVATE",
});

const request = (): NextRequest => new NextRequest("http://localhost/api/automations/reading-status");

describe("GET /api/automations/reading-status", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    const mockDb = createMockDb();
    db.current = mockDb;
    user.current = createFakeUser({ timezone: "UTC", minimumPagesForStreak: 0 });

    // The route selects the latest progress row alongside each book.
    const privateBookRow = { ...privateBook, readingProgresses: [] };
    vi.mocked(mockDb.book.findMany).mockResolvedValue([privateBookRow]);
    // ...and each book's latest Restart in a separate query.
    vi.mocked(mockDb.readingProgress.groupBy).mockResolvedValue([] as never);
    vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([
      createFakeReadingProgressWithBook({
        bookId: privateBook.id,
        book: privateBook,
        progress: 10,
        createdAt: new Date("2026-03-10T08:00:00Z"),
      }),
    ]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("counts a day on which only a Private Book was read toward the streak", async () => {
    const body = await (await GET(request())).json();

    expect(body.streak.current).toBe(1);
  });

  it("lists a Private Book without any privacy fields", async () => {
    const body = await (await GET(request())).json();

    expect(body.books).toEqual([
      {
        id: 7,
        title: "Private Book",
        author: "Someone",
        progress: 10,
        status: "READING",
        isbn: privateBook.isbn,
        progressBefore: null,
        restartedAt: null,
      },
    ]);
  });

  it("reports restartedAt as null for a book that was never restarted", async () => {
    const body = await (await GET(request())).json();

    expect(body.books[0].restartedAt).toBeNull();
  });

  it("reports a restarted book's Restart time as an ISO timestamp", async () => {
    vi.mocked(db.current!.readingProgress.groupBy).mockResolvedValue([
      { bookId: privateBook.id, _max: { createdAt: new Date("2026-03-09T18:30:00Z") } },
    ] as never);

    const body = await (await GET(request())).json();

    expect(body.books[0].restartedAt).toBe("2026-03-09T18:30:00.000Z");
  });

  it("takes a book's restartedAt from the latest of its Restart entries only", async () => {
    await GET(request());

    expect(db.current!.readingProgress.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        by: ["bookId"],
        where: expect.objectContaining(RESTART_WHERE),
        _max: { createdAt: true },
      }),
    );
  });

  it("judges a book recently active from logged progress only, never from an Abandonment entry", async () => {
    await GET(request());

    const bookQuery = vi.mocked(db.current!.book.findMany).mock.calls[0][0];
    expect(bookQuery?.where?.OR).toContainEqual({
      readingProgresses: { some: expect.objectContaining(READING_ROW_WHERE) },
    });
  });

  it("dates a book's latest activity from logged progress only, never from an Abandonment entry", async () => {
    await GET(request());

    const bookQuery = vi.mocked(db.current!.book.findMany).mock.calls[0][0];
    expect(bookQuery?.select?.readingProgresses).toMatchObject({ where: READING_ROW_WHERE });
  });

  it("bounds a book's progressBefore by its latest Restart", async () => {
    const restartedAt = new Date("2026-03-10T06:00:00Z");
    const loggedAfterRestart = { createdAt: new Date("2026-03-10T08:00:00Z"), progress: 10 };
    const bookRow = { ...privateBook, readingProgresses: [loggedAfterRestart] };
    vi.mocked(db.current!.book.findMany).mockResolvedValue([bookRow]);
    vi.mocked(db.current!.readingProgress.groupBy).mockResolvedValue([
      { bookId: privateBook.id, _max: { createdAt: restartedAt } },
    ] as never);
    vi.mocked(db.current!.readingProgress.findFirst).mockResolvedValue(null);

    await GET(request());

    expect(db.current!.readingProgress.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ createdAt: expect.objectContaining({ gte: restartedAt }) }),
      }),
    );
  });
});
