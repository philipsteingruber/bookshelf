import type { auth } from "@clerk/nextjs/server";
import type { Logger } from "pino";
import { vi } from "vitest";

import type { Book, Prisma, PrismaClient, ReadingGoal, ReadingProgress, User } from "@/generated/prisma/client";
import type { PrivacyMode } from "@/generated/prisma/enums";
import type { PrivacyGenre, PrivacyInput } from "@/lib/book";
import { READING_GOAL_DEFAULT_THRESHOLD } from "@/lib/constants";
import { formatRelativeDateCompact } from "@/lib/reading";
import type { ChartDataPoint, ReadingProgressWithBook, ReadingProgressWithProgressSinceLast } from "@/lib/types";
import type { BookWithSeries } from "@/lib/types/book";

// Extract the auth type from Clerk's auth() function
export type AuthType = Awaited<ReturnType<typeof auth>>;

/**
 * Creates a mock PrismaClient with the most commonly used methods.
 * Add more methods as needed for your tests.
 */
export function createMockDb(): PrismaClient {
  const mockDb = {
    book: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      count: vi.fn(),
      groupBy: vi.fn(),
    },
    readingProgress: {
      groupBy: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      delete: vi.fn(),
    },
    user: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    readingGoal: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      upsert: vi.fn(),
    },
    series: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      upsert: vi.fn(),
      create: vi.fn(),
      count: vi.fn(),
    },
    // syncBookAuthors() runs on essentially every book create/update, so
    // these default to harmless resolved values (an empty prior-links list,
    // a fresh author id, zero remaining links) rather than bare vi.fn()s —
    // otherwise every test exercising a create/update path would need its
    // own stub just to avoid "Cannot read properties of undefined". Tests
    // that actually care about author-sync behavior override these directly.
    author: {
      upsert: vi.fn().mockResolvedValue({ id: "mock-author-id" }),
      delete: vi.fn(),
    },
    bookAuthor: {
      findMany: vi.fn().mockResolvedValue([]),
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      createMany: vi.fn().mockResolvedValue({ count: 0 }),
      count: vi.fn().mockResolvedValue(0),
    },
    genre: {
      findMany: vi.fn().mockResolvedValue([]),
      updateMany: vi.fn(),
      upsert: vi.fn().mockResolvedValue({ id: "mock-genre-id" }),
    },
    $transaction: vi.fn(),
  } as unknown as PrismaClient;
  // Interactive transactions run their callback against the same mock client, so create/update paths that wrap their writes in one need no stub.
  vi.mocked(mockDb.$transaction).mockImplementation(async (callback: unknown) =>
    (callback as (tx: PrismaClient) => Promise<unknown>)(mockDb),
  );
  return mockDb;
}

/**
 * Creates a mock logger with all standard pino methods.
 */
export function createMockLogger(): Logger {
  return {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
    trace: vi.fn(),
    child: vi.fn(),
  } as unknown as Logger;
}

/**
 * Creates a fake user for testing.
 * Provide overrides for any fields you want to customize.
 */
export function createFakeUser(overrides: Partial<User> = {}): User {
  return {
    id: "test-user-123",
    clerkId: "clerk-user-123",
    email: "test@example.com",
    firstName: "Test",
    lastName: "User",
    imageUrl: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    defaultReadingThreshold: READING_GOAL_DEFAULT_THRESHOLD,
    timezone: "UTC",
    minimumPagesForStreak: 0,
    ...overrides,
  } as User;
}

/**
 * Creates a fake book for testing.
 * Provide overrides for any fields you want to customize.
 * Returns a BookWithSeries (includes the series relation as null by default)
 * plus the Genres the privacy module reads (none by default), so it can stand
 * in for a book loaded with PRIVACY_GENRES_INCLUDE.
 */
export function createFakeBook(
  overrides: Partial<BookWithSeries & { genres: PrivacyGenre[] }> = {},
): BookWithSeries & { genres: PrivacyGenre[] } {
  return {
    id: 1,
    userId: "test-user-123",
    title: "Test Book",
    titleSort: "test book",
    author: "Test Author",
    authorSort: "author, test",
    isbn: "1234567890",
    publishedYear: 2026,
    pageCount: 300,
    progress: 0,
    status: "READING",
    privacyMode: "AUTOMATIC",
    genres: [],
    rating: null,
    goodreadsRating: null,
    goodreadsUrl: null,
    googleBooksUrl: null,
    review: null,
    coverUrl: null,
    seriesName: null,
    seriesId: null,
    seriesIndex: null,
    summary: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    startedAt: null,
    finishedAt: null,
    series: null,
    ...overrides,
  } as BookWithSeries & { genres: PrivacyGenre[] };
}

/**
 * Creates fake reading progress for testing.
 * Provide overrides for any fields you want to customize.
 */
export function createFakeReadingProgress(overrides: Partial<ReadingProgress> = {}): ReadingProgress {
  return {
    id: "test-progress-123",
    userId: "test-user-123",
    bookId: 1,
    progress: 50,
    kind: "PROGRESS",
    comments: null,
    createdAt: new Date(),
    ...overrides,
  } as ReadingProgress;
}

export function createFakeReadingProgressWithProgressSinceLast(
  overrides: Partial<ReadingProgressWithProgressSinceLast> = {},
): ReadingProgressWithProgressSinceLast {
  const readingProgress = createFakeReadingProgress(overrides);

  return {
    ...readingProgress,
    progressSinceLast: 10,
    ...overrides,
  } as ReadingProgressWithProgressSinceLast;
}

export const createFakeReadingProgressWithBook = (
  overrides?: Partial<ReadingProgressWithBook>,
): ReadingProgressWithBook => {
  const fakeBook = createFakeBook();
  const fakeProgress = createFakeReadingProgress();

  const bookId = overrides?.book?.id ?? fakeBook.id;

  return {
    ...fakeProgress,
    bookId,
    book: {
      pageCount: fakeBook.pageCount,
      id: fakeBook.id,
      title: fakeBook.title,
      finishedAt: fakeBook.finishedAt,
      status: fakeBook.status,
    },
    ...overrides,
  };
};

const HUNDRED_PAGE_BOOK = { id: 1, pageCount: 100, title: "A Book", finishedAt: null, status: "READING" } as const;

/**
 * A progress entry on an unfinished 100-page book, so each percentage point is one page. The book carries its
 * privacy fields, so the entry also fits queries that load progress for the privacy filter.
 */
export const createFakeProgressOnHundredPageBook = (
  createdAt: Date | string,
  progress: number,
  privacyMode: PrivacyMode = "AUTOMATIC",
): ReadingProgressWithBook & { book: PrivacyInput } => ({
  ...createFakeReadingProgressWithBook({
    bookId: HUNDRED_PAGE_BOOK.id,
    book: HUNDRED_PAGE_BOOK,
    createdAt: new Date(createdAt),
    progress,
  }),
  book: { ...HUNDRED_PAGE_BOOK, privacyMode, genres: [] },
});

export const createFakeReadingGoal = (overrides?: Partial<ReadingGoal>): ReadingGoal => {
  const currentYear = new Date().getFullYear();
  return {
    id: "1",
    userId: "test-user-123",
    year: currentYear,
    goal: 20,
    ...overrides,
  };
};

/**
 * Creates a mock tRPC context with sensible defaults.
 * This is the context object you pass to router.createCaller().
 */
export function createMockContext(
  mockDb: PrismaClient,
  mockLogger: Logger,
  options: {
    clerkId?: string;
  } = {},
): { db: PrismaClient; auth: AuthType; logger: Logger } {
  const clerkId = options.clerkId ?? "clerk-user-123";

  return {
    db: mockDb,
    auth: { userId: clerkId } as unknown as AuthType,
    logger: mockLogger,
  };
}

export function createFakeChartDataPoint(overrides: Partial<ChartDataPoint> = {}): ChartDataPoint {
  const date = overrides.date ?? new Date();
  return {
    date,
    displayDate: formatRelativeDateCompact(date),
    progress: 10,
    progressSinceLast: 10,
    comments: null,
    fullDate: date.toLocaleString(),
    originalEntry: createFakeReadingProgressWithProgressSinceLast({
      progress: 10,
      progressSinceLast: 10,
    }),
    ...overrides,
  } as ChartDataPoint;
}

export interface MockStorage {
  getItem: () => string | null;
  setItem: (_key: string, value: string) => void;
}
/**
 * Creates a mock storage object for testing localStorage-dependent code.
 * Returns an object with vi.fn() spies for getItem and setItem.
 *
 * @param initialValue - The initial value to return from getItem (simulates existing storage)
 */
export function createMockStorage(initialValue: string | null = null): MockStorage {
  let stored = initialValue;
  return {
    getItem: vi.fn(() => stored),
    setItem: vi.fn((_key: string, value: string) => {
      stored = value;
    }),
  };
}

/**
 * Creates a mock return value for tRPC's useQuery hook.
 * Use this when mocking trpc.*.useQuery in component/hook tests.
 *
 * Cast to `never` so it can be assigned to any useQuery mock without type errors.
 * This is a common pattern for test utilities where type safety is less critical.
 *
 * @param overrides - Override any default values
 */
export function createMockUseQueryReturn<TData = null>(
  overrides: Partial<{
    data: TData;
    isPending: boolean;
    isPlaceholderData: boolean;
    isError: boolean;
    error: Error | null;
  }> = {},
): never {
  return {
    data: null as TData,
    isPending: false,
    isPlaceholderData: false,
    isError: false,
    error: null,
    ...overrides,
  } as never;
}

export function createMockCaller<
  TRouter extends {
    createCaller: (ctx: { db: PrismaClient; auth: AuthType; logger: Logger }) => TCaller;
  },
  TCaller = ReturnType<TRouter["createCaller"]>,
>(
  router: TRouter,
  options: {
    userId?: string;
    clerkId?: string;
    mockUser?: User;
    mockDb?: PrismaClient;
    mockLogger?: Logger;
  } = {},
): {
  caller: TCaller;
  mockDb: PrismaClient;
  mockLogger: Logger;
  mockUser: User;
  context: { db: PrismaClient; auth: AuthType; logger: Logger };
} {
  const mockDb = options.mockDb ?? createMockDb();
  const mockLogger = options.mockLogger ?? createMockLogger();

  const userId = options.userId ?? "test-user-123";
  const clerkId = options.clerkId ?? "clerk-user-123";

  // Mock the user lookup that happens in the auth middleware
  const mockUser = options.mockUser ?? createFakeUser({ id: userId, clerkId });
  vi.mocked(mockDb.user.findUnique).mockResolvedValue(mockUser);

  const context = createMockContext(mockDb, mockLogger, { clerkId });
  const caller = router.createCaller(context) as TCaller;

  return {
    caller,
    mockDb,
    mockLogger,
    mockUser,
    context,
  };
}

/**
 * Inserts a user into a real database (the `prisma` of `createTestDatabase()`), for `*.db.test.ts` files. Call it
 * with different `clerkId`s for several users.
 */
export function seedUser(prisma: PrismaClient, clerkId = "clerk-user-123"): Promise<User> {
  return prisma.user.create({ data: { clerkId, name: `User ${clerkId}`, email: `${clerkId}@example.com` } });
}

/**
 * Inserts a book owned by `userId` into a real database, for `*.db.test.ts` files. Any column can be overridden;
 * give books of one user distinct titles, calibreIds or ISBNs where the test needs them apart.
 */
export function seedBook(
  prisma: PrismaClient,
  userId: string,
  overrides: Partial<Prisma.BookUncheckedCreateInput> = {},
): Promise<Book> {
  return prisma.book.create({
    data: {
      title: "Tide 1",
      titleSort: "tide 1",
      author: "Ada Marsh",
      authorSort: "marsh, ada",
      ...overrides,
      userId,
    },
  });
}

/**
 * Builds a tRPC caller backed by a real database (the `prisma` of `createTestDatabase()`), for `*.db.test.ts`
 * files. Seeds a user, signs the caller in as that user's Clerk id, and returns both. Call it twice with different
 * `clerkId`s for a second user. Only the logger is a mock.
 */
export async function createDatabaseCaller<
  TRouter extends {
    createCaller: (ctx: { db: PrismaClient; auth: AuthType; logger: Logger }) => TCaller;
  },
  TCaller = ReturnType<TRouter["createCaller"]>,
>(router: TRouter, prisma: PrismaClient, options: { clerkId?: string } = {}): Promise<{ caller: TCaller; user: User }> {
  const clerkId = options.clerkId ?? "clerk-user-123";
  const user = await seedUser(prisma, clerkId);
  const caller = router.createCaller(createMockContext(prisma, createMockLogger(), { clerkId })) as TCaller;
  return { caller, user };
}

/**
 * Creates a mock TRPC client error for testing error handlers.
 *
 * @param code - The TRPC error code (e.g., "NOT_FOUND", "FORBIDDEN")
 * @param message - Optional error message
 */
export function createMockTRPCError(
  code: string,
  message = "Error message",
): { message: string; data: { code: string } } {
  return {
    message,
    data: { code },
  };
}
