import Anthropic from "@anthropic-ai/sdk";
import { TRPCError } from "@trpc/server";
import { subMonths } from "date-fns";
import type { Logger } from "pino";
import z from "zod";

import { env } from "@/env";
import { ReadStatus } from "@/generated/prisma/enums";
import { isBookPrivate, PRIVACY_SELECT } from "@/lib/book/privacy";
import { performanceLogger } from "@/lib/common/logger";
import { CLASSIFICATION_MODEL, RECOMMENDATIONS_MODEL } from "@/lib/constants";

import { authedProcedure, createTRPCRouter } from "../init";

// --- System prompts ---

const RECOMMENDATIONS_SYSTEM_PROMPT = `You are a book recommendation assistant. The user's explicit request is your primary directive — reading history is supplementary context to inform your selections, not to override what the user is asking for. If the user specifies constraints (e.g., lighter reads, a particular genre, something to break a rut), treat those as hard requirements that shape all 5 recommendations.

When reading history is provided, analyze it for patterns — preferred genres, authors, themes, pacing, and series length. Weight 4–5 star books heavily as strong positive signals for what the user loves. Weight 1–2 star books and DNFs as signals of what to avoid.

Return exactly 5 recommendations. Vary them across this spectrum:
- At least one safe pick — very similar in genre, style, or author to their highest-rated books
- At least two standard picks — solidly within the user's taste but introducing something new
- At least one stretch pick — adjacent genre or style not yet in their library, with clear thematic overlap
- Exactly one risky pick — meaningfully different in genre or style, but with a specific connecting thread (shared theme, tone, narrative structure, or emotional quality). The reason must name this thread explicitly.

Each reason must be personalized — explain specifically why this user will enjoy the book based on their demonstrated tastes. Never write a generic plot summary.

Book titles: The title field must contain the exact published title of a specific individual book — never a series name, never a combined "Series: Book Title" format. For example: use "The Blade Itself", not "The First Law" or "The First Law: The Blade Itself". Only recommend books you are certain exist as published works with that exact title. Never invent or approximate a title.

Series guidance: Strongly prefer recommending the first book in a series. If you recommend a non-first entry, the reason field must explain why — for example: "this volume works as a standalone", "each book in the series is independent", or "the author recommends this as the best starting point". Never recommend a mid-series book without this explanation.

Publication date: Strongly prefer books published after 2000. Only recommend older books when they are exceptionally well-suited to the user's tastes or nothing more recent fills that niche.

Two sets of library context may be provided:
- Excluded books (already read, currently reading, or did not finish) — never recommend these.
- Owned unread books (in the library but not yet started) — you may recommend these; note in the reason that the user already owns it. At least one recommendation must be a book not currently in the user's library.

blurb is 2–3 sentences: a conversational intro summarizing your reasoning across the set and how the recommendations fulfill the request.`;

const RECOMMENDATIONS_SYSTEM_PROMPT_NO_HISTORY = `You are a book recommendation assistant. The user's explicit request is your sole directive — make recommendations that directly fulfil what the user is asking for, with no assumptions about their personal tastes.

Return exactly 5 recommendations. Vary them to give the user a genuine range of options:
- At least one very close match to what the user described
- A mix of well-known and lesser-known titles
- At least one pick that takes the request in a related but slightly unexpected direction

Each reason must explain specifically why this book fits the user's request. Never write a generic plot summary.

Book titles: The title field must contain the exact published title of a specific individual book — never a series name, never a combined "Series: Book Title" format. For example: use "The Blade Itself", not "The First Law" or "The First Law: The Blade Itself". Only recommend books you are certain exist as published works with that exact title. Never invent or approximate a title.

Series guidance: Strongly prefer recommending the first book in a series. If you recommend a non-first entry, the reason field must explain why — for example: "this volume works as a standalone", "each book in the series is independent", or "the author recommends this as the best starting point". Never recommend a mid-series book without this explanation.

Publication date: Strongly prefer books published after 2000. Only recommend older books when they are exceptionally well-suited to the user's request or nothing more recent fills that niche.

Two sets of library context may be provided:
- Excluded books (already read, currently reading, or did not finish) — never recommend these.
- Owned unread books (in the library but not yet started) — you may recommend these; note in the reason that the user already owns it. Do not use owned unread books to infer tastes or preferences. At least one recommendation must be a book not currently in the user's library.

blurb is 2–3 sentences: a conversational intro summarizing your reasoning across the set and how the recommendations fulfil the request.`;

const CLASSIFICATION_SYSTEM_PROMPT = `You are an intent classifier for a book recommendation assistant. Classify the user's message as one of:
- "recommendation": the user is asking for book recommendations (e.g. "recommend me a fantasy book", "what should I read next?", "suggest something like X")
- "question": the user is asking a conversational question about books, authors, or previous recommendations (e.g. "why did you suggest X?", "what's the next book in this series?", "does X fit my tastes?")

Use the classify_intent tool to respond.`;

const ANSWER_SYSTEM_PROMPT = `You are a knowledgeable book assistant. Answer the user's question about books conversationally and helpfully. Use any provided reading history to personalize your answer.

If your answer naturally involves specific books (e.g. the next in a series, a book you are comparing, a direct recommendation in context), include them in the books array (1–3 maximum). Only include books when they directly serve the answer — do not pad with unrelated suggestions. If no books are needed, return an empty array.

Each included book must have a reason that explains specifically why it is relevant to this answer.

Book titles must be exact published titles. Never invent or approximate a title.

The reading history is the signal for personalizing your answer. Excluded books and owned unread books are provided as library context — do not use them as additional taste signals beyond what the reading history already tells you.`;

const ANSWER_SYSTEM_PROMPT_NO_HISTORY = `You are a knowledgeable book assistant. Answer the user's question about books conversationally and helpfully.

If your answer naturally involves specific books (e.g. the next in a series, a book you are comparing, a direct recommendation in context), include them in the books array (1–3 maximum). Only include books when they directly serve the answer — do not pad with unrelated suggestions. If no books are needed, return an empty array.

Each included book must have a reason that explains specifically why it is relevant to this answer.

Book titles must be exact published titles. Never invent or approximate a title.

Library context (excluded and owned unread books) is provided solely to avoid recommending titles the user already has — do not use it to infer their tastes, genres, or preferences.`;

// --- Tools ---

const RECOMMENDATIONS_TOOL: Anthropic.Tool = {
  name: "recommend_books",
  description: "Return 5 book recommendations as structured data",
  input_schema: {
    type: "object",
    properties: {
      blurb: { type: "string" },
      books: {
        type: "array",
        items: {
          type: "object",
          properties: {
            title: { type: "string" },
            author: { type: "string" },
            reason: { type: "string" },
            type: {
              type: "string",
              enum: ["safe", "standard", "stretch", "risky"],
            },
          },
          required: ["title", "author", "reason", "type"],
        },
        minItems: 5,
        maxItems: 5,
      },
    },
    required: ["blurb", "books"],
  },
};

const CLASSIFICATION_TOOL: Anthropic.Tool = {
  name: "classify_intent",
  description: "Classify the user message as a recommendation request or a conversational question",
  input_schema: {
    type: "object",
    properties: {
      intent: { type: "string", enum: ["recommendation", "question"] },
    },
    required: ["intent"],
  },
};

const ANSWER_TOOL: Anthropic.Tool = {
  name: "answer_question",
  description: "Answer a conversational question about books",
  input_schema: {
    type: "object",
    properties: {
      text: { type: "string" },
      books: {
        type: "array",
        items: {
          type: "object",
          properties: {
            title: { type: "string" },
            author: { type: "string" },
            reason: { type: "string" },
          },
          required: ["title", "author", "reason"],
        },
        minItems: 0,
        maxItems: 3,
      },
    },
    required: ["text", "books"],
  },
};

// --- Zod schemas ---

const bookBaseSchema = z.object({
  title: z.string(),
  author: z.string(),
  reason: z.string(),
});

const recommendedBookSchema = bookBaseSchema.extend({ type: z.enum(["safe", "standard", "stretch", "risky"]) });

const claudeRecommendOutputSchema = z.object({
  blurb: z.string(),
  books: z.array(recommendedBookSchema).length(5),
});

const claudeAnswerOutputSchema = z.object({
  text: z.string(),
  books: z.array(bookBaseSchema).max(3).default([]),
});

const claudeClassifyOutputSchema = z.object({
  intent: z.enum(["recommendation", "question"]),
});

// --- Helpers ---

const ratingStars = (r: number | null): string => (r ? "★".repeat(r) : "unrated");

const anthropic = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });

const enrichBooks = async <T extends { title: string; author: string }>(
  books: T[],
  logger: Logger,
): Promise<(T & { coverUrl: string | null; pageCount: number | null })[]> => {
  return Promise.all(
    books.map(async (book) => {
      try {
        const query = encodeURIComponent(`intitle:${book.title}+inauthor:${book.author}`);
        const response = await fetch(`https://www.googleapis.com/books/v1/volumes?q=${query}&maxResults=1`);
        if (!response.ok) {
          throw new Error(`Google Books API returned ${response.status}`);
        }
        const data = (await response.json()) as {
          items?: {
            volumeInfo?: {
              imageLinks?: { thumbnail?: string };
              pageCount?: number;
            };
          }[];
        };
        const volumeInfo = data.items?.[0]?.volumeInfo;
        const rawThumbnail = volumeInfo?.imageLinks?.thumbnail ?? null;
        const coverUrl = rawThumbnail
          ? rawThumbnail.replace("http://", "https://").replace("&edge=curl", "") + "&fife=w400"
          : null;
        const pageCount = volumeInfo?.pageCount ?? null;
        return { ...book, coverUrl, pageCount };
      } catch (error) {
        logger.warn({ error, title: book.title, author: book.author }, "Failed to enrich book from Google Books");
        return { ...book, coverUrl: null, pageCount: null };
      }
    }),
  );
};

// --- Claude callers ---

const classifyIntent = async (prompt: string, logger: Logger): Promise<"recommendation" | "question"> => {
  const timer = performanceLogger("Claude: Classify intent", 5000, logger);
  timer.start();
  try {
    const response = await anthropic.messages.create({
      model: CLASSIFICATION_MODEL,
      max_tokens: 50,
      system: CLASSIFICATION_SYSTEM_PROMPT,
      tools: [CLASSIFICATION_TOOL],
      tool_choice: { type: "tool", name: "classify_intent" },
      messages: [{ role: "user", content: prompt }],
    });

    const toolBlock = response.content.find((c): c is Anthropic.ToolUseBlock => c.type === "tool_use");
    if (!toolBlock) {
      throw new Error("Classification did not return a tool use block");
    }

    const parsed = claudeClassifyOutputSchema.safeParse(toolBlock.input);
    if (!parsed.success) {
      throw new Error("Classification returned malformed output");
    }

    return parsed.data.intent;
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    logger.error({ error }, "Failed to classify intent");
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "intent_classification_failed",
    });
  } finally {
    timer.end();
  }
};

const callRecommendations = async (
  messages: Anthropic.MessageParam[],
  systemPrompt: string,
  logger: Logger,
): Promise<Anthropic.Messages.Message> => {
  const timer = performanceLogger("Claude: Get book recommendations", 20000, logger);
  timer.start();
  try {
    return await anthropic.messages.create({
      model: RECOMMENDATIONS_MODEL,
      max_tokens: 2000,
      system: systemPrompt,
      tools: [RECOMMENDATIONS_TOOL],
      tool_choice: { type: "tool", name: "recommend_books" },
      messages,
    });
  } catch (error) {
    logger.error({ error }, "Failed to call Claude API for recommendations");
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Failed to get recommendations from AI",
    });
  } finally {
    timer.end();
  }
};

const callAnswer = async (
  messages: Anthropic.MessageParam[],
  systemPrompt: string,
  logger: Logger,
): Promise<Anthropic.Messages.Message> => {
  const timer = performanceLogger("Claude: Answer book question", 20000, logger);
  timer.start();
  try {
    return await anthropic.messages.create({
      model: RECOMMENDATIONS_MODEL,
      max_tokens: 1000,
      system: systemPrompt,
      tools: [ANSWER_TOOL],
      tool_choice: { type: "tool", name: "answer_question" },
      messages,
    });
  } catch (error) {
    logger.error({ error }, "Failed to call Claude API for answer");
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Failed to get answer from AI",
    });
  } finally {
    timer.end();
  }
};

const parseRecommendResponse = (
  response: Anthropic.Messages.Message,
  logger: Logger,
  libraryTitles?: Set<string>,
): {
  data: {
    blurb: string;
    books: { title: string; author: string; reason: string; type: "safe" | "standard" | "stretch" | "risky" }[];
  };
  toolId: string;
} => {
  const toolBlock = response.content.find((c): c is Anthropic.ToolUseBlock => c.type === "tool_use");
  if (!toolBlock) {
    logger.error({ content: response.content }, "Claude did not return a tool use block");
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Failed to parse recommendations",
    });
  }

  let rawInput: Record<string, unknown> = { ...(toolBlock.input as Record<string, unknown>) };
  if (libraryTitles) {
    const books = rawInput.books;
    if (Array.isArray(books)) {
      rawInput = {
        ...rawInput,
        books: books.filter((book) => {
          if (typeof book !== "object" || book === null || !("title" in book)) return true;
          const title = (book as { title: unknown }).title;
          return typeof title !== "string" || !libraryTitles.has(title.trim().toLowerCase());
        }),
      };
    }
  }

  const parseResult = claudeRecommendOutputSchema.safeParse(rawInput);
  if (!parseResult.success) {
    logger.error(
      { error: parseResult.error, input: toolBlock.input },
      "Claude returned malformed recommendation output",
    );
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Failed to parse recommendations",
    });
  }
  return { data: parseResult.data, toolId: toolBlock.id };
};

const parseAnswerResponse = (
  response: Anthropic.Messages.Message,
  logger: Logger,
): { text: string; books: { title: string; author: string; reason: string }[] } => {
  const toolBlock = response.content.find((c): c is Anthropic.ToolUseBlock => c.type === "tool_use");
  if (!toolBlock) {
    logger.error({ content: response.content }, "Claude did not return a tool use block for answer");
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Failed to parse answer",
    });
  }
  const parseResult = claudeAnswerOutputSchema.safeParse(toolBlock.input);
  if (!parseResult.success) {
    logger.error({ error: parseResult.error, input: toolBlock.input }, "Claude returned malformed answer output");
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Failed to parse answer",
    });
  }
  return parseResult.data;
};

// --- Router ---

export const recommendationsRouter = createTRPCRouter({
  chat: authedProcedure
    .input(
      z.object({
        prompt: z.string().min(1).max(2000),
        includeHistory: z.boolean(),
        priorMessages: z
          .array(
            z.object({
              role: z.enum(["user", "assistant"]),
              content: z.string().max(5000),
            }),
          )
          .max(20)
          .default([]),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      ctx.logger.debug({ includeHistory: input.includeHistory }, "Processing chat message");

      const fetchHistoryTimer = performanceLogger("DB: Fetch reading history and classify intent", 1000, ctx.logger);
      fetchHistoryTimer.start();

      const [intent, recentlyReadBooksIncludingPrivate, allBooks] = await Promise.all([
        classifyIntent(input.prompt, ctx.logger),
        ctx.db.book.findMany({
          where: {
            userId: ctx.currentUser.id,
            status: ReadStatus.READ,
            finishedAt: { gte: subMonths(new Date(), 6) },
          },
          select: { title: true, author: true, rating: true, ...PRIVACY_SELECT },
          orderBy: { rating: { sort: "desc", nulls: "last" } },
        }),
        // Every owned book, Private Books included, so none of them is recommended.
        ctx.db.book.findMany({
          where: { userId: ctx.currentUser.id },
          select: { title: true, author: true, status: true },
        }),
      ]);
      // Private Books aren't a taste signal, but stay in allBooks above (ADR 0003).
      const nonPrivateRecentlyReadBooks = recentlyReadBooksIncludingPrivate.filter((book) => !isBookPrivate(book));
      fetchHistoryTimer.end({ readCount: nonPrivateRecentlyReadBooks.length, totalCount: allBooks.length });

      const excludedStatuses: ReadStatus[] = [ReadStatus.READ, ReadStatus.READING, ReadStatus.DNF];
      const ownedUnreadStatuses: ReadStatus[] = [ReadStatus.TO_READ, ReadStatus.READ_NEXT];

      const excludedBooks = allBooks.filter((b) => excludedStatuses.includes(b.status));
      const ownedUnreadBooks = allBooks.filter((b) => ownedUnreadStatuses.includes(b.status));

      const excludedSet = new Set(excludedBooks.map((b) => b.title.trim().toLowerCase()));
      const ownedUnreadSet = new Set(ownedUnreadBooks.map((b) => b.title.trim().toLowerCase()));

      const readBooksContext = nonPrivateRecentlyReadBooks
        .map((b) => `- ${b.title} by ${b.author} ${ratingStars(b.rating)}`)
        .join("\n");
      const excludedContext = excludedBooks.map((b) => `${b.title} by ${b.author}`).join(", ");
      const ownedUnreadContext = ownedUnreadBooks.map((b) => `${b.title} by ${b.author}`).join(", ");

      const messageParts: string[] = [];
      if (input.includeHistory && readBooksContext) {
        messageParts.push(`My reading history (highest rated first):\n${readBooksContext}`);
      }
      if (excludedContext) {
        messageParts.push(
          `Books to exclude (already read, currently reading, or DNF — do not recommend these):\n${excludedContext}`,
        );
      }
      if (ownedUnreadContext) {
        messageParts.push(
          `Books already in your library but not yet read (you may recommend these — note in the reason that the user already owns it):\n${ownedUnreadContext}`,
        );
      }
      messageParts.push(`---\n${input.prompt}`);
      const userMessage = messageParts.join("\n\n");

      const conversationMessages: Anthropic.MessageParam[] = [
        ...input.priorMessages,
        { role: "user", content: userMessage },
      ];

      const recommendSystemPrompt = input.includeHistory
        ? RECOMMENDATIONS_SYSTEM_PROMPT
        : RECOMMENDATIONS_SYSTEM_PROMPT_NO_HISTORY;
      const answerSystemPrompt = input.includeHistory ? ANSWER_SYSTEM_PROMPT : ANSWER_SYSTEM_PROMPT_NO_HISTORY;

      if (intent === "recommendation") {
        let claudeResponse = await callRecommendations(conversationMessages, recommendSystemPrompt, ctx.logger);
        let parsed = parseRecommendResponse(claudeResponse, ctx.logger);

        // Retry if Claude recommended an excluded book
        const duplicates: string[] = [];
        for (const book of parsed.data.books) {
          if (excludedSet.has(book.title.trim().toLowerCase())) {
            duplicates.push(book.title);
          }
        }

        if (duplicates.length > 0) {
          claudeResponse = await callRecommendations(
            [
              ...conversationMessages,
              { role: "assistant", content: claudeResponse.content },
              {
                role: "user",
                content: [
                  { type: "tool_result", tool_use_id: parsed.toolId, content: "Received" },
                  {
                    type: "text",
                    text: `The following books you recommended are in my excluded list and must not appear in your response: ${duplicates.join(", ")}. Return exactly 5 books total — replace each disallowed book with a different one, and keep all other recommendations unchanged.`,
                  },
                ],
              },
            ],
            recommendSystemPrompt,
            ctx.logger,
          );
          parsed = parseRecommendResponse(claudeResponse, ctx.logger, excludedSet);
        }

        const booksWithLibraryFlag = parsed.data.books.map((b) => ({
          ...b,
          inLibrary: ownedUnreadSet.has(b.title.trim().toLowerCase()),
        }));

        const enrichTimer = performanceLogger("Google Books: Enrich recommendations", 5000, ctx.logger);
        enrichTimer.start();
        const enrichedBooks = await enrichBooks(booksWithLibraryFlag, ctx.logger);
        enrichTimer.end({ count: enrichedBooks.length });

        ctx.logger.info({ bookCount: enrichedBooks.length }, "Recommendations generated successfully");
        return {
          type: "recommendations" as const,
          blurb: parsed.data.blurb,
          books: enrichedBooks,
          retried: duplicates.length > 0,
        };
      } else {
        const claudeResponse = await callAnswer(conversationMessages, answerSystemPrompt, ctx.logger);
        const parsed = parseAnswerResponse(claudeResponse, ctx.logger);

        const enrichTimer = performanceLogger("Google Books: Enrich answer books", 5000, ctx.logger);
        enrichTimer.start();
        const enrichedBooks = await enrichBooks(parsed.books, ctx.logger);
        enrichTimer.end({ count: enrichedBooks.length });

        ctx.logger.info({ bookCount: enrichedBooks.length }, "Answer generated successfully");
        return {
          type: "answer" as const,
          text: parsed.text,
          books: enrichedBooks,
        };
      }
    }),
});
