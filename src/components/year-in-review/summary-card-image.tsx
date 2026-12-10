import {
  CardHeader,
  colors,
  StatTile,
  statTiles,
  type SummaryCardImageProps,
  TopRatedCovers,
} from "./summary-card-parts";

/** The square Summary Card layout (for chats), rendered to a PNG by `next/og`. Stat tiles sit two to a row. */
const SummaryCardImage = ({ content, covers }: SummaryCardImageProps): React.ReactElement => (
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
    <CardHeader yearLabel={content.yearLabel} />

    <div style={{ display: "flex", flexWrap: "wrap", gap: 32 }}>
      {statTiles(content).map((stat) => (
        <StatTile key={stat.label} {...stat} />
      ))}
    </div>

    <TopRatedCovers covers={covers} />
  </div>
);

export default SummaryCardImage;
