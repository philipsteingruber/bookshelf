import type { auth } from "@clerk/nextjs/server";
import type { Logger } from "pino";
import { vi } from "vitest";

import type { PrismaClient, ReadingGoal, ReadingProgress, User } from "@/generated/prisma/client";
import type { PrivacyMode } from "@/generated/prisma/enums";
import type { ReadingProgressWhereInput } from "@/generated/prisma/models/ReadingProgress";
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
  return {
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

/** The columns a fake reading-progress query can filter and sort on. */
const QUERYABLE_PROGRESS_FIELDS = ["id", "userId", "bookId", "progress", "kind", "createdAt"] as const;
type QueryableProgressField = (typeof QUERYABLE_PROGRESS_FIELDS)[number];
type ScalarValue = string | number | Date;

const isQueryableProgressField = (field: string): field is QueryableProgressField =>
  (QUERYABLE_PROGRESS_FIELDS as readonly string[]).includes(field);

const comparable = (value: ScalarValue): string | number => (value instanceof Date ? value.getTime() : value);

const isScalarValue = (value: unknown): value is ScalarValue =>
  typeof value === "string" || typeof value === "number" || value instanceof Date;

/** Whether `value` passes one Prisma scalar filter: a plain value, or an object of `equals`/`in`/`lt`/`lte`/`gt`/`gte`. */
const matchesScalarFilter = (value: ScalarValue, filter: unknown): boolean => {
  if (isScalarValue(filter)) return comparable(value) === comparable(filter);
  if (typeof filter !== "object" || filter === null) {
    throw new Error(`Fake reading-progress query: unsupported filter ${String(filter)}`);
  }
  const actual = comparable(value);
  return Object.entries(filter).every(([operator, operand]: [string, unknown]) => {
    if (operator === "in" && Array.isArray(operand)) {
      return operand.some((option: unknown) => isScalarValue(option) && comparable(option) === actual);
    }
    if (!isScalarValue(operand)) {
      throw new Error(`Fake reading-progress query: unsupported operand for "${operator}"`);
    }
    const expected = comparable(operand);
    switch (operator) {
      case "equals":
        return actual === expected;
      case "lt":
        return actual < expected;
      case "lte":
        return actual <= expected;
      case "gt":
        return actual > expected;
      case "gte":
        return actual >= expected;
      default:
        throw new Error(`Fake reading-progress query: unsupported operator "${operator}"`);
    }
  });
};

/**
 * Whether a reading-progress entry matches a Prisma `where`, as the database would decide it. Covers the scalar
 * filters the app uses on reading progress and throws on anything else, so a query the fake can't answer fails
 * loudly rather than matching by accident.
 */
export const matchesReadingProgressWhere = (entry: ReadingProgress, where: ReadingProgressWhereInput = {}): boolean =>
  Object.entries(where).every(([field, filter]: [string, unknown]) => {
    if (filter === undefined) return true;
    if (!isQueryableProgressField(field)) {
      throw new Error(`Fake reading-progress query: unsupported field "${field}"`);
    }
    return matchesScalarFilter(entry[field], filter);
  });

/** The parts of a `readingProgress.findFirst` (or a `take: 1` relation query) a fake can answer. */
export interface ReadingProgressLookup {
  where?: ReadingProgressWhereInput;
  orderBy?: Partial<Record<"createdAt" | "progress", "asc" | "desc">>;
}

/** A `readingProgress.findFirst` that answers each lookup like the database would, over `history`. */
export const findFirstIn =
  (history: ReadingProgress[]) =>
  ({ where, orderBy }: ReadingProgressLookup): Promise<ReadingProgress | null> => {
    const matches = history.filter((entry) => matchesReadingProgressWhere(entry, where));
    const direction = (order: "asc" | "desc"): number => (order === "asc" ? 1 : -1);
    const sorted = matches.toSorted((a, b) =>
      orderBy?.progress
        ? (a.progress - b.progress) * direction(orderBy.progress)
        : (a.createdAt.getTime() - b.createdAt.getTime()) * direction(orderBy?.createdAt ?? "asc"),
    );
    return Promise.resolve(sorted[0] ?? null);
  };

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
    isError: boolean;
    error: Error | null;
  }> = {},
): never {
  return {
    data: null as TData,
    isPending: false,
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
