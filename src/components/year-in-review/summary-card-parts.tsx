import type { SummaryCardContent } from "@/lib/year-in-review/summary-card";

// Pieces shared by the square and portrait Summary Card layouts, rendered to PNG by `next/og`.
// Satori (behind next/og) supports a flexbox subset of CSS: every element with more than one child needs
// `display: flex`, and styles must be inline. Tailwind classes and ShadCN components don't apply here.

const COVER_WIDTH = 168;
const COVER_HEIGHT = 252;

/** The default tile width: two tiles side by side on the square card. */
const STAT_TILE_WIDTH = 468;

export const colors = {
  background: "#18181b",
  panel: "#27272a",
  foreground: "#fafafa",
  muted: "#a1a1aa",
  accent: "#fbbf24",
};

export interface SummaryCardImageCover {
  id: number;
  title: string;
  /** An inlined data URI, or null to draw a placeholder. */
  src: string | null;
}

export interface SummaryCardImageProps {
  content: SummaryCardContent;
  covers: SummaryCardImageCover[];
}

export interface StatTileProps {
  label: string;
  value: string;
  detail?: string;
  /** Long values such as author names render smaller so they fit the tile. */
  compact?: boolean;
  width?: number;
  /** CSS padding; the portrait card uses a tighter one to fit two rows of covers. */
  padding?: string;
  /** Keeps a compact value on one line, cut with an ellipsis, so the tile never grows taller. */
  singleLine?: boolean;
}

/** The card's stat tiles in display order, leaving out any whose stat is absent. */
export const statTiles = (content: SummaryCardContent): StatTileProps[] => [
  { label: "Books finished", value: content.booksFinished, detail: content.goalResult },
  { label: "Pages read", value: content.pagesRead },
  ...(content.topAuthor ? [{ label: "Top author", value: content.topAuthor, compact: true }] : []),
  ...(content.longestStreak ? [{ label: "Longest streak", value: content.longestStreak }] : []),
  // Only the portrait content carries these, so the square card never shows them
  ...(content.topGenres ? [{ label: "Top genres", value: content.topGenres, compact: true }] : []),
  ...(content.seriesCompleted ? [{ label: "Series completed", value: content.seriesCompleted, compact: true }] : []),
];

export const SectionLabel = ({ children }: { children: string }): React.ReactElement => (
  <span style={{ fontSize: 22, letterSpacing: 3, textTransform: "uppercase", color: colors.muted }}>{children}</span>
);

export const CardHeader = ({ yearLabel }: { yearLabel: string }): React.ReactElement => (
  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
    <span style={{ fontSize: 26, letterSpacing: 4, textTransform: "uppercase", color: colors.muted }}>
      Year in Review
    </span>
    <span style={{ fontSize: 88, lineHeight: 1.1 }}>{yearLabel}</span>
  </div>
);

export const StatTile = ({
  label,
  value,
  detail,
  compact = false,
  width = STAT_TILE_WIDTH,
  padding = "28px 32px",
  singleLine = false,
}: StatTileProps): React.ReactElement => (
  <div
    style={{
      display: "flex",
      flexDirection: "column",
      gap: 8,
      width,
      padding,
      borderRadius: 24,
      backgroundColor: colors.panel,
    }}
  >
    <SectionLabel>{label}</SectionLabel>
    <span
      style={{
        fontSize: compact ? 40 : 72,
        lineHeight: 1.1,
        color: colors.foreground,
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: compact && !singleLine ? "normal" : "nowrap",
      }}
    >
      {value}
    </span>
    {detail && <span style={{ fontSize: 24, color: colors.accent }}>{detail}</span>}
  </div>
);

const Cover = ({ cover }: { cover: SummaryCardImageCover }): React.ReactElement =>
  cover.src ? (
    // eslint-disable-next-line @next/next/no-img-element -- rendered to PNG by Satori, not in the browser
    <img
      src={cover.src}
      alt={cover.title}
      width={COVER_WIDTH}
      height={COVER_HEIGHT}
      style={{ objectFit: "cover", borderRadius: 12 }}
    />
  ) : (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        width: COVER_WIDTH,
        height: COVER_HEIGHT,
        padding: 16,
        borderRadius: 12,
        backgroundColor: colors.panel,
        color: colors.muted,
        fontSize: 20,
        textAlign: "center",
        overflow: "hidden",
      }}
    >
      {cover.title}
    </div>
  );

/** The "Top rated" row of covers; renders nothing when no Finished Book is rated. */
export const TopRatedCovers = ({ covers }: { covers: SummaryCardImageCover[] }): React.ReactElement | null =>
  covers.length > 0 ? (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <SectionLabel>Top rated</SectionLabel>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 24 }}>
        {covers.map((cover) => (
          <Cover key={cover.id} cover={cover} />
        ))}
      </div>
    </div>
  ) : null;
