import { describe, expect, it } from "vitest";

import type { ReadStatus } from "@/generated/prisma/enums";

import { isRestartable, isStatusTransitionAllowed } from "./status-transition";

describe("isRestartable", () => {
  it.each(["DNF", "READING"] as const)("allows restarting a %s book", (status) => {
    expect(isRestartable(status)).toBe(true);
  });

  it.each(["READ", "TO_READ", "READ_NEXT"] as const)("refuses restarting a %s book", (status) => {
    expect(isRestartable(status)).toBe(false);
  });
});

describe("isStatusTransitionAllowed", () => {
  it("rejects moving a READ book to DNF", () => {
    expect(isStatusTransitionAllowed("READ", "DNF")).toBe(false);
  });

  const allowedPairs: (readonly [ReadStatus, ReadStatus])[] = [
    ["READ", "TO_READ"],
    ["READ", "READ_NEXT"],
    ["READ", "READING"],
    ["READ", "READ"],
    ["DNF", "READING"],
  ];

  it.each(allowedPairs)("allows moving a %s book to %s", (from, to) => {
    expect(isStatusTransitionAllowed(from, to)).toBe(true);
  });
});
