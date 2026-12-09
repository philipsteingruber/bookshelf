import { ImageResponse } from "next/og";
import { NextResponse } from "next/server";

import { TRPCError } from "@trpc/server";
import { getHTTPStatusCodeFromError } from "@trpc/server/http";

import SummaryCardImage, { SUMMARY_CARD_SIZE } from "@/components/year-in-review/summary-card-image";
import { logger } from "@/lib/common/logger";
import { fetchCoverDataUri } from "@/lib/year-in-review/fetch-cover";
import { buildSummaryCard } from "@/lib/year-in-review/summary-card";
import { parseReviewYear } from "@/lib/year-in-review/year-in-review";
import { createCallerFactory, createTRPCContext } from "@/trpc/init";
import { appRouter } from "@/trpc/routers/_app";

const createCaller = createCallerFactory(appRouter);

/**
 * The Summary Card as a 1:1 PNG. Goes through the Story's own `getReview` procedure (which loads with
 * `loadYearInReviewInput` and builds with `buildYearInReview`), so the card shows exactly the Story's stats,
 * a signed-out reader gets 401 and an ineligible year 404. Rendered server-side so covers from other hosts are
 * fetched here, never by the browser.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ year: string }> }): Promise<Response> {
  const year = parseReviewYear((await params).year);
  if (year == null) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  try {
    const review = await createCaller(createTRPCContext).yearInReview.getReview(year);
    const content = buildSummaryCard(review);

    const covers = await Promise.all(
      content.covers.map(async ({ id, title, coverUrl }) => ({
        id,
        title,
        src: await fetchCoverDataUri(coverUrl, logger),
      })),
    );

    return new ImageResponse(<SummaryCardImage content={content} covers={covers} />, {
      width: SUMMARY_CARD_SIZE,
      height: SUMMARY_CARD_SIZE,
      // Reader-specific, and the current year changes as reading is logged
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    if (error instanceof TRPCError) {
      return NextResponse.json({ error: error.message }, { status: getHTTPStatusCodeFromError(error) });
    }
    logger.error({ error, year }, "Failed to render Summary Card");
    return NextResponse.json({ error: "Failed to render Summary Card" }, { status: 500 });
  }
}
