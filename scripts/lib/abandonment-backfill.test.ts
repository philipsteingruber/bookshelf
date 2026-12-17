import { describe, expect, it } from "vitest";

import { type AbandonmentCandidate, backfillAbandonments } from "./abandonment-backfill";

describe("backfillAbandonments", () => {
  const dnfAt = new Date("2025-04-12T18:30:00Z");

  const book = (id: number, overrides: Partial<AbandonmentCandidate> = {}): AbandonmentCandidate => ({
    id,
    title: `Book ${id}`,
    progress: 40,
    dnfAt,
    abandonmentDates: [],
    ...overrides,
  });

  interface RunResult {
    logged: string;
    errors: string;
    writes: AbandonmentCandidate[];
  }

  async function run(
    apply: boolean,
    books: AbandonmentCandidate[] = [book(1)],
    recordAbandonment: (candidate: AbandonmentCandidate) => Promise<boolean> = async () => true,
  ): Promise<RunResult> {
    const lines: string[] = [];
    const errorLines: string[] = [];
    const writes: AbandonmentCandidate[] = [];
    await backfillAbandonments({
      books,
      apply,
      log: (line) => lines.push(line),
      logError: (line) => errorLines.push(line),
      recordAbandonment: async (candidate) => {
        writes.push(candidate);
        return recordAbandonment(candidate);
      },
    });
    return { logged: lines.join("\n"), errors: errorLines.join("\n"), writes };
  }

  it("lists each DNF book with the abandonment date it will be given", async () => {
    const { logged } = await run(false);

    expect(logged).toContain(`[1] Book 1: ${dnfAt.toISOString()}`);
  });

  it("writes nothing in a dry run", async () => {
    const { writes } = await run(false);

    expect(writes).toEqual([]);
  });

  it("records an Abandonment for each listed book when applied", async () => {
    const { writes } = await run(true, [book(1), book(2)]);

    expect(writes.map(({ id }) => id)).toEqual([1, 2]);
  });

  it("skips a book that already has an Abandonment entry at its abandonment date", async () => {
    const { writes } = await run(true, [book(1, { abandonmentDates: [new Date(dnfAt)] }), book(2)]);

    expect(writes.map(({ id }) => id)).toEqual([2]);
  });

  it("reports how many books it would change for the maintenance runner", async () => {
    const { logged } = await run(false, [book(1), book(2)]);

    expect(logged).toContain("MAINTENANCE_RESULT: changes=2");
  });

  it("reports zero changes when every DNF book already has its Abandonment entry", async () => {
    const { logged } = await run(false, [book(1, { abandonmentDates: [dnfAt] })]);

    expect(logged).toContain("MAINTENANCE_RESULT: changes=0");
  });

  const failFirstWrite = async ({ id }: AbandonmentCandidate): Promise<boolean> => {
    if (id === 1) throw new Error("connection lost");
    return true;
  };

  it("keeps recording the remaining books after a failed write", async () => {
    const { writes } = await run(true, [book(1), book(2)], failFirstWrite);

    expect(writes.map(({ id }) => id)).toEqual([1, 2]);
  });

  it("returns the number of failed writes so the script can exit non-zero", async () => {
    const outcome = await backfillAbandonments({
      books: [book(1), book(2)],
      apply: true,
      log: () => undefined,
      logError: () => undefined,
      recordAbandonment: failFirstWrite,
    });

    expect(outcome).toEqual({ failed: 1 });
  });

  it("reports a failed write with its error", async () => {
    const { errors } = await run(true, [book(1), book(2)], failFirstWrite);

    expect(errors).toContain("connection lost");
  });
});
