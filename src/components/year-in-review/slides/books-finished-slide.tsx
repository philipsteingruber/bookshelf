import { Badge } from "@/components/ui/badge";
import { withInProgressSuffix } from "@/lib/year-in-review/in-progress-label";
import type { BooksFinishedStat } from "@/lib/year-in-review/year-in-review";

import SlideFrame from "../slide-frame";

interface BooksFinishedSlideProps {
  stat: BooksFinishedStat;
  isInProgress: boolean;
}

const BooksFinishedSlide = ({ stat, isInProgress }: BooksFinishedSlideProps): React.ReactElement => {
  const { count, goal } = stat;

  return (
    <SlideFrame eyebrow={withInProgressSuffix("Books finished", isInProgress)}>
      <span className="text-7xl font-bold tabular-nums sm:text-9xl">{count}</span>
      <span className="text-muted-foreground text-lg">{count === 1 ? "book" : "books"}</span>
      {goal && (
        <div className="flex flex-col items-center gap-2">
          <Badge variant={goal.met ? "default" : "secondary"}>
            {goal.met ? "Goal reached" : isInProgress ? "Goal in progress" : "Goal missed"}
          </Badge>
          <p className="text-muted-foreground text-sm">
            {count} of {goal.target} book{goal.target === 1 ? "" : "s"}
          </p>
        </div>
      )}
    </SlideFrame>
  );
};

export default BooksFinishedSlide;
