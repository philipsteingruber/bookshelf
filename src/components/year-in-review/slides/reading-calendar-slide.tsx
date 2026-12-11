import { ReadingCalendarGrid } from "@/components/reading-calendar/reading-calendar-grid";
import type { ReadingCalendarStat } from "@/lib/year-in-review/reading-calendar";

import SlideFrame from "../slide-frame";

interface ReadingCalendarSlideProps {
  stat: ReadingCalendarStat;
  year: number;
  isInProgress: boolean;
}

/**
 * The year's Reading Calendar as a static grid: no popovers or focusable cells, and it fits the slide's width
 * with no scroll container, so taps and swipes still move the Story. The grid's caption is the text alternative.
 * For the year in progress, the days after today show as not yet come.
 */
const ReadingCalendarSlide = ({ stat, year, isInProgress }: ReadingCalendarSlideProps): React.ReactElement => {
  const { days, readingDays, today } = stat;

  return (
    <SlideFrame eyebrow={isInProgress ? "Reading Calendar so far" : "Reading Calendar"}>
      <p className="text-2xl font-bold sm:text-4xl">
        {isInProgress ? "You've read on " : "You read on "}
        <span className="tabular-nums">{readingDays.toLocaleString("en-US")}</span> {readingDays === 1 ? "day" : "days"}
      </p>
      <ReadingCalendarGrid year={year} days={days} today={today} fit="width" />
    </SlideFrame>
  );
};

export default ReadingCalendarSlide;
