import { describe, expect, it } from "vitest";

import { backfillDnfAt, type DnfAtCandidate, deriveDnfAt } from "./dnf-at";

describe("deriveDnfAt", () => {
  it("dates the book from its most recent progress entry regardless of input order", () => {
    const latest = new Date("2024-06-30T21:15:00Z");
    const progress = [
      { createdAt: new Date("2024-05-01T08:00:00Z") },
      { createdAt: latest },
      { createdAt: new Date("2024-06-02T19:45:00Z") },
    ];

    expect(deriveDnfAt(progress)).toEqual(latest);
  });

  it("leaves the book undated when it has no progress entries", () => {
    expect(deriveDnfAt([])).toBeNull();
  });
});

describe("backfillDnfAt", () => {
  const lastProgress = new Date("2024-06-30T21:15:00Z");

  const book = (id: number, progressDates: Date[] = []): DnfAtCandidate => ({
    id,
    title: `Book ${id}`,
    readingProgresses: progressDates.map((createdAt) => ({ createdAt })),
  });

  interface RunResult {
    logged: string;
    errors: string;
    writes: { id: number; dnfAt: Date }[];
  }

  async function run(
    apply: boolean,
    books: DnfAtCandidate[] = [book(1, [lastProgress]), book(2)],
    setDnfAt: (id: number, dnfAt: Date) => Promise<boolean> = async () => true,
  ): Promise<RunResult> {
    const lines: string[] = [];
    const errorLines: string[] = [];
    const writes: { id: number; dnfAt: Date }[] = [];
    await backfillDnfAt({
      books,
      apply,
      log: (line) => lines.push(line),
      logError: (line) => errorLines.push(line),
      setDnfAt: async (id, dnfAt) => {
        writes.push({ id, dnfAt });
        return setDnfAt(id, dnfAt);
      },
    });
    return { logged: lines.join("\n"), errors: errorLines.join("\n"), writes };
  }

  it("lists each book to date with the date derived from its progress", async () => {
    const { logged } = await run(false);

    expect(logged).toContain("[1] Book 1: 2024-06-30T21:15:00.000Z");
  });

  it("reports the number of books to date for the maintenance runner", async () => {
    const { logged } = await run(false);

    expect(logged).toContain("MAINTENANCE_RESULT: changes=1");
  });

  it("writes nothing in dry-run mode", async () => {
    const { writes } = await run(false);

    expect(writes).toEqual([]);
  });

  it("dates every DNF book that has progress when applied", async () => {
    const { writes } = await run(true);

    expect(writes).toEqual([{ id: 1, dnfAt: lastProgress }]);
  });

  it("reports a book the write skipped as no longer an undated DNF", async () => {
    const { logged } = await run(true, [book(1, [lastProgress])], async () => false);

    expect(logged).toContain('Skipped [1] "Book 1": no longer an undated DNF');
  });

  it("keeps dating the remaining books after one write fails", async () => {
    const failFirst = async (id: number): Promise<boolean> => {
      if (id === 1) throw new Error("connection reset");
      return true;
    };

    const { writes } = await run(true, [book(1, [lastProgress]), book(3, [lastProgress])], failFirst);

    expect(writes.map((write) => write.id)).toEqual([1, 3]);
  });

  it("logs a failed write as an error naming the book", async () => {
    const { errors } = await run(true, [book(1, [lastProgress])], async () => {
      throw new Error("connection reset");
    });

    expect(errors).toContain('Failed to update [1] "Book 1": connection reset');
  });
});
