import type { SummaryCardContent } from "@/lib/year-in-review/summary-card";

/** The Summary Card's rendered size: square, at a resolution that stays sharp when shared on Discord. */
export const SUMMARY_CARD_SIZE = 1080;

const COVER_WIDTH = 168;
const COVER_HEIGHT = 252;

const colors = {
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

interface SummaryCardImageProps {
  content: SummaryCardContent;
  covers: SummaryCardImageCover[];
}

interface StatTileProps {
  label: string;
  value: string;
  detail?: string;
  /** Long values such as author names render smaller so they fit the tile. */
  compact?: boolean;
}

// Satori (behind next/og) supports a flexbox subset of CSS: every element with more than one child needs
// `display: flex`, and styles must be inline. Tailwind classes and ShadCN components don't apply here.
const StatTile = ({ label, value, detail, compact = false }: StatTileProps): React.ReactElement => (
  <div
    style={{
      display: "flex",
      flexDirection: "column",
      gap: 8,
      width: 468,
      padding: "28px 32px",
      borderRadius: 24,
      backgroundColor: colors.panel,
    }}
  >
    <span style={{ fontSize: 22, letterSpacing: 3, textTransform: "uppercase", color: colors.muted }}>{label}</span>
    <span
      style={{
        fontSize: compact ? 40 : 72,
        lineHeight: 1.1,
        color: colors.foreground,
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: compact ? "normal" : "nowrap",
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

/** The Summary Card layout, rendered to a PNG by `next/og`. */
const SummaryCardImage = ({ content, covers }: SummaryCardImageProps): React.ReactElement => {
  const stats: StatTileProps[] = [
    { label: "Books finished", value: content.booksFinished, detail: content.goalResult },
    { label: "Pages read", value: content.pagesRead },
    ...(content.topAuthor ? [{ label: "Top author", value: content.topAuthor, compact: true }] : []),
    ...(content.longestStreak ? [{ label: "Longest streak", value: content.longestStreak }] : []),
  ];

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 56,
        width: "100%",
        height: "100%",
        padding: 56,
        backgroundColor: colors.background,
        color: colors.foreground,
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <span style={{ fontSize: 26, letterSpacing: 4, textTransform: "uppercase", color: colors.muted }}>
          Year in Review
        </span>
        <span style={{ fontSize: 88, lineHeight: 1.1 }}>{content.yearLabel}</span>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 32 }}>
        {stats.map((stat) => (
          <StatTile key={stat.label} {...stat} />
        ))}
      </div>

      {covers.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <span style={{ fontSize: 22, letterSpacing: 3, textTransform: "uppercase", color: colors.muted }}>
            Top rated
          </span>
          <div style={{ display: "flex", gap: 24 }}>
            {covers.map((cover) => (
              <Cover key={cover.id} cover={cover} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default SummaryCardImage;
