import { describe, expect, it } from "vitest";

import { ratingSchema } from "./rating";

describe("ratingSchema", () => {
  it("accepts a half-star rating", () => {
    expect(ratingSchema.safeParse(4.5).success).toBe(true);
  });

  it("accepts a whole-star rating", () => {
    expect(ratingSchema.safeParse(3).success).toBe(true);
  });

  it("accepts the lowest half star", () => {
    expect(ratingSchema.safeParse(0.5).success).toBe(true);
  });

  it("rejects a rating between half steps", () => {
    expect(ratingSchema.safeParse(4.3).success).toBe(false);
  });

  it("rejects zero stars", () => {
    expect(ratingSchema.safeParse(0).success).toBe(false);
  });

  it("rejects a rating above five stars", () => {
    expect(ratingSchema.safeParse(5.5).success).toBe(false);
  });
});
