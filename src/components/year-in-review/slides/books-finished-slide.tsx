import { Badge } from "@/components/ui/badge";
import type { BooksFinishedStat } from "@/lib/year-in-review/books-finished";

import SlideFrame from "../slide-frame";

interface BooksFinishedSlideProps {
  stat: BooksFinishedStat;
  isInProgress: boolean;
}

const getGoalLabel = (met: boolean, isInProgress: boolean): string => {
  if (met) return "Goal reached";
  return isInProgress ? "Goal in progress" : "Goal missed";
};

const BooksFinishedSlide = ({ stat, isInProgress }: BooksFinishedSlideProps): React.ReactElement => {
  const { count, goal } = stat;

  return (
    <SlideFrame eyebrow={isInProgress ? "Books finished so far" : "Books finished"}>
      <span className="text-7xl font-bold tabular-nums sm:text-9xl">{count}</span>
      <span className="text-muted-foreground text-lg">{count === 1 ? "book" : "books"}</span>
      {goal && (
        <div className="flex flex-col items-center gap-2">
          <Badge variant={goal.met ? "default" : "secondary"}>{getGoalLabel(goal.met, isInProgress)}</Badge>
          <p className="text-muted-foreground text-sm">
            {count} of {goal.target} {goal.target === 1 ? "book" : "books"}
          </p>
        </div>
      )}
    </SlideFrame>
  );
};

export default BooksFinishedSlide;
