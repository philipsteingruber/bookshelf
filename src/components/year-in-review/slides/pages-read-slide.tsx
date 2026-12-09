import type { PagesReadStat } from "@/lib/year-in-review/pages-read";

import SlideFrame from "../slide-frame";

interface PagesReadSlideProps {
  stat: PagesReadStat;
  isInProgress: boolean;
}

const PagesReadSlide = ({ stat, isInProgress }: PagesReadSlideProps): React.ReactElement => {
  const { total } = stat;

  return (
    <SlideFrame eyebrow={isInProgress ? "Pages read so far" : "Pages read"}>
      <span className="text-6xl font-bold tabular-nums sm:text-8xl">{total.toLocaleString("en-US")}</span>
      <span className="text-muted-foreground text-lg">{total === 1 ? "page" : "pages"}</span>
      <p className="text-muted-foreground max-w-sm text-sm sm:text-base">
        Every page counts, from the books you finished to the ones you&apos;re still reading or set aside.
      </p>
    </SlideFrame>
  );
};

export default PagesReadSlide;
