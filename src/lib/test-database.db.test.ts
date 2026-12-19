import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestDatabase, type TestDatabase } from "./test-database";

describe("createTestDatabase", () => {
  let db: TestDatabase;
  beforeAll(async () => {
    db = await createTestDatabase();
  });
  beforeEach(async () => {
    await db.reset();
  });
  afterAll(async () => {
    await db.close();
  });

  it("enforces the schema's unique constraints", async () => {
    await db.prisma.user.create({ data: { clerkId: "c1", name: "A", email: "a@example.com" } });
    await expect(db.prisma.user.create({ data: { clerkId: "c2", name: "B", email: "a@example.com" } })).rejects.toThrow(
      /Unique constraint/,
    );
  });

  // Relies on Vitest running a file's tests in order: the one above leaves a user behind.
  it("starts each test with empty tables", async () => {
    expect(await db.prisma.user.count()).toBe(0);
  });
});
