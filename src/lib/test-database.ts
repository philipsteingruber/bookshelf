import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { PrismaPg } from "@prisma/adapter-pg";
import { inject } from "vitest";

import { PrismaClient } from "@/generated/prisma/client";

export interface TestDatabase {
  prisma: PrismaClient;
  // Empties every table and restarts id sequences.
  reset(): Promise<void>;
  close(): Promise<void>;
}

// An in-process Postgres (PGlite) holding the full schema, reached through the
// same @prisma/adapter-pg adapter production uses. Only for `*.db.test.ts`
// files, whose project's global setup provides the schema SQL. One per test
// file: create it in beforeAll, reset it in beforeEach, close it in afterAll.
//
// pglite and pglite-socket are pinned to 0.3.15 / 0.0.20 on purpose:
// pglite-socket 0.3.4 (with pglite 0.6.3) drops the connection on the first
// query after any failed query, which breaks every test that expects an error.
// Recheck that before upgrading.
export async function createTestDatabase(): Promise<TestDatabase> {
  const db = await PGlite.create();
  await db.exec(inject("schemaSql"));
  const tables = await db.query<{ list: string }>(
    "SELECT string_agg(format('%I', tablename), ', ') AS list FROM pg_tables WHERE schemaname = 'public'",
  );
  const truncate = `TRUNCATE ${tables.rows[0]!.list} RESTART IDENTITY CASCADE`;

  // Port 0 lets the OS pick a free port, so parallel test files never clash.
  const server = new PGLiteSocketServer({ db, port: 0, host: "127.0.0.1" });
  await server.start();
  const prisma = new PrismaClient({
    // One connection only: pglite-socket serves a single client at a time, so a second pooled
    // connection (opened by Promise.all or a query with includes) stalls until the first idles out.
    adapter: new PrismaPg({ connectionString: `postgresql://postgres@${server.getServerConn()}/postgres`, max: 1 }),
  });

  return {
    prisma,
    reset: async () => {
      await prisma.$executeRawUnsafe(truncate);
    },
    close: async () => {
      await prisma.$disconnect();
      await server.stop();
      await db.close();
    },
  };
}
