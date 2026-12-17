// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PrismaClient } from "@/generated/prisma/client";
import {
  createFakeBook,
  createFakeReadingProgress,
  createFakeReadingProgressWithBook,
  createFakeUser,
  createMockDb,
  findFirstIn,
} from "@/lib/test-utils";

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
      },
    ]);
  });

  it("counts none of the reading before a book's latest Restart as its progressBefore", async () => {
    const restartedAt = new Date("2026-03-10T06:00:00Z");
    const loggedAfterRestart = createFakeReadingProgress({
      bookId: privateBook.id,
      progress: 10,
      createdAt: new Date("2026-03-10T08:00:00Z"),
    });
    // Before the 24h cutoff, so it would anchor progressBefore if the Restart didn't bound it
    const loggedBeforeRestart = createFakeReadingProgress({
      bookId: privateBook.id,
      progress: 80,
      createdAt: new Date("2026-03-09T10:00:00Z"),
    });
    const bookRow = { ...privateBook, readingProgresses: [loggedAfterRestart] };
    vi.mocked(db.current!.book.findMany).mockResolvedValue([bookRow]);
    vi.mocked(db.current!.readingProgress.groupBy).mockResolvedValue([
      { bookId: privateBook.id, _max: { createdAt: restartedAt } },
    ] as never);
    vi.mocked(db.current!.readingProgress.findFirst).mockImplementation(
      findFirstIn([loggedBeforeRestart, loggedAfterRestart]) as unknown as PrismaClient["readingProgress"]["findFirst"],
    );

    const body = await (await GET(request())).json();

    expect(body.books[0].progressBefore).toBe(0);
  });
});
