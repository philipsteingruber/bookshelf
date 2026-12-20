import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { Book } from "@/generated/prisma/client";
import { createTestDatabase, type TestDatabase } from "@/lib/test-database";
import { createDatabaseCaller, seedBook } from "@/lib/test-utils";

import { statsRouter } from "./stats";

const LAST_YEAR = new Date().getUTCFullYear() - 1;
const LAST_YEAR_PERIOD = { from: `${LAST_YEAR}-01-01`, to: `${LAST_YEAR}-12-31` };
const finishedLastYear = new Date(`${LAST_YEAR}-06-15T12:00:00Z`);

describe("statsRouter against a real database", () => {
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

  /** A Finished Book of last year with the given Genres and credited authors. */
  const seedFinishedBook = (
    userId: string,
    title: string,
    { genres = [], authors = [] }: { genres?: { name: string; isPrivate?: boolean }[]; authors?: string[] } = {},
  ): Promise<Book> =>
    seedBook(db.prisma, userId, {
      title,
      status: "READ",
      progress: 100,
      pageCount: 300,
      finishedAt: finishedLastYear,
      genres: {
        connectOrCreate: genres.map(({ name, isPrivate = false }) => ({
          where: { userId_name: { userId, name } },
          create: { name, userId, isPrivate },
        })),
      },
      authors: {
        create: authors.map((name, order) => ({
          order,
          author: {
            connectOrCreate: {
              where: { name_userId: { name, userId } },
              create: { name, sort: name.toLowerCase(), userId },
            },
          },
        })),
      },
    });

  describe("getPeriodStats", () => {
    it("leaves out a book made private by a Private Genre", async () => {
      const { caller, user } = await createDatabaseCaller(statsRouter, db.prisma);
      await seedFinishedBook(user.id, "Open", { genres: [{ name: "Fantasy" }] });
      await seedFinishedBook(user.id, "Hidden", { genres: [{ name: "Secret", isPrivate: true }] });

      const stats = await caller.getPeriodStats({ period: LAST_YEAR_PERIOD });

      expect(stats.booksFinished).toBe(1);
    });

    it("names the Top Author from each book's credited authors", async () => {
      const { caller, user } = await createDatabaseCaller(statsRouter, db.prisma);
      await seedFinishedBook(user.id, "First", { authors: ["Le Guin"] });
      await seedFinishedBook(user.id, "Second", { authors: ["Le Guin", "Banks"] });

      const stats = await caller.getPeriodStats({ period: LAST_YEAR_PERIOD });

      expect(stats.topAuthors?.authors).toEqual(["Le Guin"]);
    });

    it("counts only books with a chosen Genre", async () => {
      const { caller, user } = await createDatabaseCaller(statsRouter, db.prisma);
      await seedFinishedBook(user.id, "Dragons", { genres: [{ name: "Fantasy" }] });
      await seedFinishedBook(user.id, "Ghosts", { genres: [{ name: "Horror" }] });

      const stats = await caller.getPeriodStats({ period: LAST_YEAR_PERIOD, genres: ["Horror"] });

      expect(stats.booksFinished).toBe(1);
    });

    it("rejects a custom range whose first day is after its last", async () => {
      const { caller } = await createDatabaseCaller(statsRouter, db.prisma);

      await expect(caller.getPeriodStats({ period: { from: "2025-04-05", to: "2025-02-03" } })).rejects.toThrow();
    });

    it("leaves out another reader's books", async () => {
      const { caller } = await createDatabaseCaller(statsRouter, db.prisma);
      const { user: other } = await createDatabaseCaller(statsRouter, db.prisma, { clerkId: "clerk-other" });
      await seedFinishedBook(other.id, "Theirs");

      const stats = await caller.getPeriodStats({ period: LAST_YEAR_PERIOD });

      expect(stats.booksFinished).toBe(0);
    });
  });

  describe("getOptions", () => {
    it("offers only Genres that aren't private", async () => {
      const { caller, user } = await createDatabaseCaller(statsRouter, db.prisma);
      await seedFinishedBook(user.id, "Open", { genres: [{ name: "Fantasy" }, { name: "Secret", isPrivate: true }] });

      const { genres } = await caller.getOptions();

      expect(genres).toEqual(["Fantasy"]);
    });

    it("offers the past years with reading", async () => {
      const { caller, user } = await createDatabaseCaller(statsRouter, db.prisma);
      await seedFinishedBook(user.id, "Open");

      const { years } = await caller.getOptions();

      expect(years).toEqual([LAST_YEAR]);
    });
  });
});
