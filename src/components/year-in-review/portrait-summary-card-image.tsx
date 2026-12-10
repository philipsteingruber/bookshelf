import { SUMMARY_CARD_FORMAT_SPECS } from "@/lib/year-in-review/summary-card-format";

import {
  CardHeader,
  colors,
  StatTile,
  statTiles,
  type SummaryCardImageProps,
  TopRatedCovers,
} from "./summary-card-parts";

const PADDING = 72;
/** Full width inside the padding of the portrait card. */
const TILE_WIDTH = SUMMARY_CARD_FORMAT_SPECS.portrait.size.width - 2 * PADDING;

/**
 * The portrait (9:16) Summary Card layout, for phone stories, rendered to a PNG by `next/og`. Shows the same
 * contents as the square card, plus the Top Genres and Completed Series when present, one stat tile per row.
 */
const PortraitSummaryCardImage = ({ content, covers }: SummaryCardImageProps): React.ReactElement => (
  <div
    style={{
      display: "flex",
      flexDirection: "column",
      gap: 56,
      width: "100%",
      height: "100%",
      padding: PADDING,
      backgroundColor: colors.background,
      color: colors.foreground,
    }}
  >
    <CardHeader yearLabel={content.yearLabel} />

    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      {statTiles(content).map((stat) => (
        <StatTile key={stat.label} {...stat} width={TILE_WIDTH} />
      ))}
    </div>

    <TopRatedCovers covers={covers} />
  </div>
);

export default PortraitSummaryCardImage;
