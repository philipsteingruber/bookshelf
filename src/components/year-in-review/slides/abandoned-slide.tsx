import type { AbandonedStat } from "@/lib/year-in-review/abandoned";

import SlideFrame from "../slide-frame";

interface AbandonedSlideProps {
  stat: AbandonedStat;
  isInProgress: boolean;
}

/** Always shown: a year with no Abandoned Books is celebrated rather than skipped. */
const AbandonedSlide = ({ stat, isInProgress }: AbandonedSlideProps): React.ReactElement => {
  const { count } = stat;
  const eyebrow = isInProgress ? "Books abandoned so far" : "Books abandoned";

  if (count === 0) {
    return (
      <SlideFrame eyebrow={eyebrow}>
        <span className="text-7xl font-bold tabular-nums sm:text-9xl">0</span>
        <p className="text-lg font-medium sm:text-xl">
          {isInProgress ? "You haven't given up on a single book yet." : "You didn't give up on a single book."}
        </p>
        <p className="text-muted-foreground max-w-sm text-sm sm:text-base">
          No DNFs this year. Every book you started, you saw through.
        </p>
      </SlideFrame>
    );
  }

  return (
    <SlideFrame eyebrow={eyebrow}>
      <span className="text-7xl font-bold tabular-nums sm:text-9xl">{count}</span>
      <span className="text-muted-foreground text-lg">{count === 1 ? "book" : "books"} set aside</span>
      <p className="text-muted-foreground max-w-sm text-sm sm:text-base">
        Not every book is the right one. Knowing when to stop is part of reading well.
      </p>
    </SlideFrame>
  );
};

export default AbandonedSlide;
