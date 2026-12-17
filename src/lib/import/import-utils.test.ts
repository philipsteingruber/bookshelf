import { describe, expect, it } from "vitest";

import { missingAbandonment } from "./import-utils";

describe("missingAbandonment", () => {
  const dnfAt = new Date("2025-04-12T18:30:00.000Z");
  const dnfBook = { status: "DNF" as const, progress: 40, dnfAt };

  it("dates an Abandonment entry to an older export's dnfAt on a DNF book", () => {
    expect(missingAbandonment(dnfBook, [])?.createdAt).toEqual(dnfAt);
  });

  it("gives the Abandonment entry the book's progress so it credits no pages", () => {
    expect(missingAbandonment(dnfBook, [])?.progress).toBe(40);
  });

  it("adds nothing when the export already carries an Abandonment entry at the book's dnfAt", () => {
    const entries = [{ kind: "ABANDONMENT" as const, createdAt: new Date(dnfAt) }];

    expect(missingAbandonment(dnfBook, entries)).toBeNull();
  });

  it("still adds the Abandonment when the export's only entry at the book's dnfAt is plain progress", () => {
    const entries = [{ kind: "PROGRESS" as const, createdAt: new Date(dnfAt) }];

    expect(missingAbandonment(dnfBook, entries)?.kind).toBe("ABANDONMENT");
  });

  it("still adds the Abandonment when the export's Abandonment entries are at other dates", () => {
    const entries = [{ kind: "ABANDONMENT" as const, createdAt: new Date("2024-01-01T00:00:00.000Z") }];

    expect(missingAbandonment(dnfBook, entries)?.createdAt).toEqual(dnfAt);
  });

  it("adds nothing for a book that isn't DNF", () => {
    expect(missingAbandonment({ ...dnfBook, status: "READING" }, [])).toBeNull();
  });

  it("adds nothing for a DNF book without a dnfAt", () => {
    expect(missingAbandonment({ ...dnfBook, dnfAt: null }, [])).toBeNull();
  });
});
