import { describe, expect, it } from "vitest";

import type { ReadStatus } from "@/generated/prisma/enums";

import { cleanupStaleStatusDates, type StatusDateCandidate, selectStaleStatusDates } from "./stale-status-dates";

const finishedAt = new Date("2025-09-12T19:00:00Z");
const dnfAt = new Date("2025-10-03T08:00:00Z");

function book(
  id: number,
  status: ReadStatus,
  dates: { finishedAt?: Date | null; dnfAt?: Date | null } = {},
): StatusDateCandidate {
  return { id, title: `Book ${id}`, status, finishedAt: dates.finishedAt ?? null, dnfAt: dates.dnfAt ?? null };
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

    const cleared = selectStaleStatusDates(books)
      .filter((change) => change.clearFinishedAt)
      .map((change) => change.book.id);

    expect(cleared).toEqual([2, 3, 5]);
  });

  it("clears dnfAt on exactly the non-DNF books that have one", () => {
    const books = [
      book(1, "DNF", { dnfAt }),
      book(2, "READING", { dnfAt }),
      book(3, "READ", { finishedAt, dnfAt }),
      book(4, "TO_READ"),
      book(5, "DNF"),
    ];

    const cleared = selectStaleStatusDates(books)
      .filter((change) => change.clearDnfAt)
      .map((change) => change.book.id);

    expect(cleared).toEqual([2, 3]);
  });

  it("leaves out books whose dates already match their status", () => {
    const books = [book(1, "READ", { finishedAt }), book(2, "DNF", { dnfAt }), book(3, "TO_READ")];

    expect(selectStaleStatusDates(books)).toEqual([]);
  });
});

describe("cleanupStaleStatusDates", () => {
  async function run(apply: boolean): Promise<{ logged: string; writes: { field: string; ids: number[] }[] }> {
    const lines: string[] = [];
    const writes: { field: string; ids: number[] }[] = [];
    await cleanupStaleStatusDates({
      books: [book(1, "READ", { finishedAt }), book(2, "DNF", { finishedAt, dnfAt }), book(3, "READING", { dnfAt })],
      apply,
      log: (line) => lines.push(line),
      clearFinishedAt: async (ids) => {
        writes.push({ field: "finishedAt", ids });
        return ids.length;
      },
      clearDnfAt: async (ids) => {
        writes.push({ field: "dnfAt", ids });
        return ids.length;
      },
    });
    return { logged: lines.join("\n"), writes };
  }

  it("lists each stale finishedAt with the book's title, status and date", async () => {
    const { logged } = await run(false);

    expect(logged).toContain("Book 2 (DNF): finishedAt 2025-09-12T19:00:00.000Z");
  });

  it("lists each stale dnfAt with the book's title, status and date", async () => {
    const { logged } = await run(false);

    expect(logged).toContain("Book 3 (READING): dnfAt 2025-10-03T08:00:00.000Z");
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

    expect(writes).toEqual([
      { field: "finishedAt", ids: [2] },
      { field: "dnfAt", ids: [3] },
    ]);
  });
});
