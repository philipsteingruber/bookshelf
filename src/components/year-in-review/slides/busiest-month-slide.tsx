import type { BusiestMonthStat } from "@/lib/year-in-review/pages-read";

import SlideFrame from "../slide-frame";

interface BusiestMonthSlideProps {
  stat: BusiestMonthStat;
  year: number;
}

const BusiestMonthSlide = ({ stat, year }: BusiestMonthSlideProps): React.ReactElement => {
  const { month, pages } = stat;
  // A mid-month UTC date names the same month in every timezone
  const monthName = new Date(Date.UTC(year, month - 1, 15)).toLocaleString("en-US", { month: "long", timeZone: "UTC" });

  return (
    <SlideFrame eyebrow="Busiest month">
      <h2 className="text-5xl font-bold tracking-tight sm:text-7xl">{monthName}</h2>
      <p className="text-muted-foreground text-lg">
        <span className="text-foreground font-semibold tabular-nums">{pages.toLocaleString("en-US")}</span>{" "}
        {pages === 1 ? "page" : "pages"} read
      </p>
    </SlideFrame>
  );
};

export default BusiestMonthSlide;
