import { describe, expect, it } from "vitest";

import { deriveDnfAt } from "./dnf-at";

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
