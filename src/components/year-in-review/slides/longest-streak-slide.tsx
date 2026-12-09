import { format, parseISO } from "date-fns";

import { withInProgressSuffix } from "@/lib/year-in-review/in-progress-label";
import type { LongestStreakStat } from "@/lib/year-in-review/year-in-review";

import SlideFrame from "../slide-frame";

interface LongestStreakSlideProps {
  stat: LongestStreakStat;
  isInProgress: boolean;
}

/** Formats a date key (YYYY-MM-DD); parsed as a local date, so the day shown is the reader's day. */
const formatDay = (dateKey: string): string => format(parseISO(dateKey), "MMMM d");

const LongestStreakSlide = ({ stat, isInProgress }: LongestStreakSlideProps): React.ReactElement => {
  const { days, start, end } = stat;

  return (
    <SlideFrame eyebrow={withInProgressSuffix("Longest streak", isInProgress)}>
      <span className="text-7xl font-bold tabular-nums sm:text-9xl">{days}</span>
      <span className="text-muted-foreground text-lg">{days === 1 ? "day" : "days"} in a row</span>
      <p className="text-muted-foreground text-sm">
        {start === end ? formatDay(start) : `${formatDay(start)} to ${formatDay(end)}`}
      </p>
    </SlideFrame>
  );
};

export default LongestStreakSlide;
