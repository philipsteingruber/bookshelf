import { describe, expect, it } from "vitest";

import { createFakeBook } from "@/lib/test-utils";

import { exportBooksToCSV } from "./export-utils";

describe("exportBooksToCSV", () => {
  // A DNF book's abandonment dates live in its reading history (ADR 0006), which the progress CSV exports.
  it("leaves the retired dnfAt column out of the books CSV", () => {
    const book = createFakeBook({ status: "DNF", authorSort: "Author" });
    const csv = exportBooksToCSV([{ ...book, series: null, genres: [] }]);

    const [header] = csv.split("\n");

    expect(header!.split(",")).not.toContain("dnfAt");
  });
});
