import { describe, expect, it } from "vitest";

import type { ReadStatus } from "@/generated/prisma/enums";

import { type DnfAtRow, formatDnfAtListing, selectDnfAtWithoutAbandonment } from "./dnf-at-listing";

const dnfAt = new Date("2025-04-12T18:30:00Z");

function row(id: number, overrides: { status?: ReadStatus; abandonmentDates?: Date[] } = {}): DnfAtRow {
  return {
    id,
    title: `Book ${id}`,
    status: overrides.status ?? "DNF",
    dnfAt,
    abandonmentDates: overrides.abandonmentDates ?? [],
  };
}

describe("selectDnfAtWithoutAbandonment", () => {
  it("lists a book whose dnfAt has no Abandonment entry", () => {
    expect(selectDnfAtWithoutAbandonment([row(1)]).map((book) => book.id)).toEqual([1]);
  });

  it("leaves out a book with an Abandonment entry at its dnfAt", () => {
    expect(selectDnfAtWithoutAbandonment([row(1, { abandonmentDates: [new Date(dnfAt)] })])).toEqual([]);
  });

  it("lists a book whose only Abandonment entries are at other dates", () => {
    const rows = [row(1, { abandonmentDates: [new Date("2026-01-01T00:00:00Z")] })];
    expect(selectDnfAtWithoutAbandonment(rows).map((book) => book.id)).toEqual([1]);
  });

  it("lists a book that is no longer DNF", () => {
    expect(selectDnfAtWithoutAbandonment([row(1, { status: "READING" })]).map((book) => book.id)).toEqual([1]);
  });
});

describe("formatDnfAtListing", () => {
  it("shows each book's id, title, status and dnfAt", () => {
    expect(formatDnfAtListing([row(1)])).toEqual(["[1] Book 1 | status: DNF | dnfAt: 2025-04-12T18:30:00.000Z"]);
  });
});
