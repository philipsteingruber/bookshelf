import { StarRating } from "@/components/ui/star-rating";
import { withInProgressSuffix } from "@/lib/year-in-review/in-progress-label";
import type { HighestRatedStat } from "@/lib/year-in-review/year-in-review";

import SlideFrame from "../slide-frame";

interface HighestRatedSlideProps {
  stat: HighestRatedStat;
  isInProgress: boolean;
}

const HighestRatedSlide = ({ stat, isInProgress }: HighestRatedSlideProps): React.ReactElement => {
  const { rating, books } = stat;

  return (
    <SlideFrame eyebrow={withInProgressSuffix("Highest rated", isInProgress)}>
      <StarRating value={rating} onChange={() => {}} readOnly />
      <span className="text-muted-foreground text-sm">
        {books.length === 1 ? "Your top-rated book" : `${books.length} books tied for your top rating`}
      </span>
      <ul className="flex max-h-72 w-full max-w-md flex-col gap-3 overflow-y-auto">
        {books.map((book) => (
          <li key={book.id} className="flex flex-col">
            <span className="text-lg font-semibold sm:text-xl">{book.title}</span>
            <span className="text-muted-foreground text-sm">{book.author}</span>
          </li>
        ))}
      </ul>
    </SlideFrame>
  );
};

export default HighestRatedSlide;
