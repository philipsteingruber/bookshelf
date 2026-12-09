import { describe, expect, it } from "vitest";

import type { ReadStatus } from "@/generated/prisma/enums";

import { isStatusTransitionAllowed } from "./status-transition";

describe("isStatusTransitionAllowed", () => {
  it("rejects moving a READ book to DNF", () => {
    expect(isStatusTransitionAllowed("READ", "DNF")).toBe(false);
  });

  const statuses: ReadStatus[] = ["TO_READ", "READ_NEXT", "READING", "READ", "DNF"];
  const allowedPairs = statuses
    .flatMap((from) => statuses.map((to) => [from, to] as const))
    .filter(([from, to]) => !(from === "READ" && to === "DNF"));

  it.each(allowedPairs)("allows moving a %s book to %s", (from, to) => {
    expect(isStatusTransitionAllowed(from, to)).toBe(true);
  });
});
