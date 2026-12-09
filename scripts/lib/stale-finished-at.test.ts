import { describe, expect, it } from "vitest";

import type { ReadStatus } from "@/generated/prisma/enums";

import { cleanupStaleFinishedAt, type FinishedAtCandidate, selectStaleFinishedAt } from "./stale-finished-at";

const finishedAt = new Date("2025-09-12T19:00:00Z");

function book(id: number, status: ReadStatus, date: Date | null): FinishedAtCandidate {
  return { id, title: `Book ${id}`, author: "Author", status, finishedAt: date };
}

describe("selectStaleFinishedAt", () => {
  it("returns exactly the non-READ books that still have a finishedAt", () => {
    const books = [
      book(1, "READ", finishedAt),
      book(2, "READING", finishedAt),
      book(3, "DNF", finishedAt),
      book(4, "TO_READ", null),
      book(5, "READ_NEXT", finishedAt),
      book(6, "READ", null),
    ];

    expect(selectStaleFinishedAt(books).map((b) => b.id)).toEqual([2, 3, 5]);
  });
});

describe("cleanupStaleFinishedAt", () => {
  async function run(apply: boolean): Promise<{ logged: string[]; cleared: number[][] }> {
    const logged: string[] = [];
    const cleared: number[][] = [];
    await cleanupStaleFinishedAt({
      books: [book(1, "READ", finishedAt), book(2, "DNF", finishedAt)],
      apply,
      log: (line) => logged.push(line),
      clearFinishedAt: async (ids) => {
        cleared.push(ids);
        return ids.length;
      },
    });
    return { logged, cleared };
  }

  it("lists each affected book with its title, status and finishedAt", async () => {
    const { logged } = await run(false);

    expect(logged.join("\n")).toContain("Book 2 (DNF) finishedAt 2025-09-12T19:00:00.000Z");
  });

  it("leaves READ books out of the listing", async () => {
    const { logged } = await run(false);

    expect(logged.join("\n")).not.toContain("Book 1");
  });

  it("writes nothing in dry-run mode", async () => {
    const { cleared } = await run(false);

    expect(cleared).toEqual([]);
  });

  it("clears finishedAt on every affected book when applied", async () => {
    const { cleared } = await run(true);

    expect(cleared).toEqual([[2]]);
  });
});
