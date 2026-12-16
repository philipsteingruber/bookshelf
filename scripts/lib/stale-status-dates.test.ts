import { describe, expect, it } from "vitest";

import type { ReadStatus } from "@/generated/prisma/enums";

import { cleanupStaleStatusDates, type StatusDateCandidate, selectStaleStatusDates } from "./stale-status-dates";

const finishedAt = new Date("2025-09-12T19:00:00Z");

function book(id: number, status: ReadStatus, dates: { finishedAt?: Date | null } = {}): StatusDateCandidate {
  return { id, title: `Book ${id}`, status, finishedAt: dates.finishedAt ?? null };
}

describe("selectStaleStatusDates", () => {
  it("clears finishedAt on exactly the non-READ books that have one", () => {
    const books = [
      book(1, "READ", { finishedAt }),
      book(2, "READING", { finishedAt }),
      book(3, "DNF", { finishedAt }),
      book(4, "TO_READ"),
      book(5, "READ_NEXT", { finishedAt }),
      book(6, "READ"),
    ];

    expect(selectStaleStatusDates(books).map((stale) => stale.id)).toEqual([2, 3, 5]);
  });

  it("leaves out books whose dates already match their status", () => {
    const books = [book(1, "READ", { finishedAt }), book(2, "DNF"), book(3, "TO_READ")];

    expect(selectStaleStatusDates(books)).toEqual([]);
  });
});

describe("cleanupStaleStatusDates", () => {
  async function run(apply: boolean): Promise<{ logged: string; writes: number[][] }> {
    const lines: string[] = [];
    const writes: number[][] = [];
    await cleanupStaleStatusDates({
      books: [book(1, "READ", { finishedAt }), book(2, "DNF", { finishedAt }), book(3, "READING")],
      apply,
      log: (line) => lines.push(line),
      clearFinishedAt: async (ids) => {
        writes.push(ids);
        return ids.length;
      },
    });
    return { logged: lines.join("\n"), writes };
  }

  it("lists each stale finishedAt with the book's title, status and date", async () => {
    const { logged } = await run(false);

    expect(logged).toContain("Book 2 (DNF): finishedAt 2025-09-12T19:00:00.000Z");
  });

  it("leaves books with matching dates out of the listing", async () => {
    const { logged } = await run(false);

    expect(logged).not.toContain("Book 1");
  });

  it("writes nothing in dry-run mode", async () => {
    const { writes } = await run(false);

    expect(writes).toEqual([]);
  });

  it("clears every stale date when applied", async () => {
    const { writes } = await run(true);

    expect(writes).toEqual([[2]]);
  });
});
