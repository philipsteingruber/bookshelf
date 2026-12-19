import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createTestDatabase, type TestDatabase } from "./test-database";

describe("createTestDatabase", () => {
  let db: TestDatabase;
  beforeAll(async () => {
    db = await createTestDatabase();
  });
  afterAll(async () => {
    await db.close();
  });

  it("empties every table on reset", async () => {
    await db.prisma.user.create({ data: { clerkId: "clerk-reset", name: "Reset", email: "reset@example.com" } });
    await db.reset();
    expect(await db.prisma.user.count()).toBe(0);
  });
});
