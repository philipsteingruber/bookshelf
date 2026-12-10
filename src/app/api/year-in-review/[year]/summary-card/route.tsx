import { ImageResponse } from "next/og";
import { type NextRequest, NextResponse } from "next/server";

import { TRPCError } from "@trpc/server";
import { getHTTPStatusCodeFromError } from "@trpc/server/http";

import PortraitSummaryCardImage from "@/components/year-in-review/portrait-summary-card-image";
import SummaryCardImage from "@/components/year-in-review/summary-card-image";
import type { SummaryCardImageProps } from "@/components/year-in-review/summary-card-parts";
import { logger } from "@/lib/common/logger";
import { fetchCoverDataUri } from "@/lib/year-in-review/fetch-cover";
import { buildSummaryCard } from "@/lib/year-in-review/summary-card";
import {
  parseSummaryCardFormat,
  SUMMARY_CARD_FORMAT_SPECS,
  type SummaryCardFormat,
} from "@/lib/year-in-review/summary-card-format";
import { parseReviewYear } from "@/lib/year-in-review/year-in-review";
import { createCallerFactory, createTRPCContext } from "@/trpc/init";
import { appRouter } from "@/trpc/routers/_app";

const createCaller = createCallerFactory(appRouter);

// Kept beside the route rather than in the format specs: those are shared with the client slide, which must not
// pull in the `next/og` layouts
const layouts: Record<SummaryCardFormat, React.ComponentType<SummaryCardImageProps>> = {
  square: SummaryCardImage,
  portrait: PortraitSummaryCardImage,
};

/**
 * The Summary Card as a PNG: square (1:1) by default, or portrait (9:16) with `?format=portrait`; any other
 * format is a 400. Goes through the Story's own `getReview` procedure (which loads with `loadYearInReviewInput`
 * and builds with `buildYearInReview`), so the card shows exactly the Story's stats, a signed-out reader gets
 * 401 and an ineligible year 404. Rendered server-side so covers from other hosts are fetched here, never by
 * the browser.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ year: string }> }): Promise<Response> {
  const year = parseReviewYear((await params).year);
  if (year == null) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const format = parseSummaryCardFormat(request.nextUrl.searchParams.get("format"));
  if (format == null) {
    return NextResponse.json({ error: "Unknown Summary Card format" }, { status: 400 });
  }

  try {
    const review = await createCaller(createTRPCContext).yearInReview.getReview(year);
    const content = buildSummaryCard(review, format);

    const covers = await Promise.all(
      content.covers.map(async ({ id, title, coverUrl }) => ({
        id,
        title,
        src: await fetchCoverDataUri(coverUrl, logger),
      })),
    );

    const Layout = layouts[format];
    return new ImageResponse(<Layout content={content} covers={covers} />, {
      ...SUMMARY_CARD_FORMAT_SPECS[format].size,
      // Reader-specific, and the current year changes as reading is logged
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    if (error instanceof TRPCError) {
      return NextResponse.json({ error: error.message }, { status: getHTTPStatusCodeFromError(error) });
    }
    logger.error({ error, year, format }, "Failed to render Summary Card");
    return NextResponse.json({ error: "Failed to render Summary Card" }, { status: 500 });
  }
}
