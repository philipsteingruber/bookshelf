import { describe, expect, it } from "vitest";

import { createFakeBook } from "@/lib/test-utils";

import { exportBooksToCSV } from "./export-utils";

describe("exportBooksToCSV", () => {
  it("writes a DNF book's dnfAt in a dnfAt column", () => {
    const dnfAt = new Date("2025-10-03T08:00:00Z");
    // No commas in any field, so a plain split finds the columns.
    const book = createFakeBook({ status: "DNF", dnfAt, authorSort: "Author" });
    const csv = exportBooksToCSV([{ ...book, series: null, genres: [] }]);

    const [header, row] = csv.split("\n");
    const column = header!.split(",").indexOf("dnfAt");

    expect(row!.split(",")[column]).toBe("2025-10-03T08:00:00.000Z");
  });
});
