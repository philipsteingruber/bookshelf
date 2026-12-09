import { Separator } from "@/components/ui/separator";
import type { BookLengthStat, BookLengthSummary } from "@/lib/year-in-review/book-length";

import SlideFrame from "../slide-frame";

interface BookLengthSlideProps {
  stat: BookLengthStat;
}

interface BookLengthEntryProps {
  label: string;
  book: BookLengthSummary;
}

const BookLengthEntry = ({ label, book }: BookLengthEntryProps): React.ReactElement => (
  <div className="flex flex-1 flex-col items-center gap-1">
    <span className="text-muted-foreground text-xs font-semibold tracking-widest uppercase">{label}</span>
    <span className="text-5xl font-bold tabular-nums sm:text-6xl">{book.pageCount}</span>
    <span className="text-muted-foreground text-sm">pages</span>
    <p className="mt-2 line-clamp-2 max-w-xs font-semibold">{book.title}</p>
    {book.authors.length > 0 && <p className="text-muted-foreground text-sm">{book.authors.join(", ")}</p>}
  </div>
);

const BookLengthSlide = ({ stat }: BookLengthSlideProps): React.ReactElement => {
  return (
    <SlideFrame eyebrow="Longest and shortest">
      <div className="flex w-full flex-col items-center gap-6 sm:flex-row sm:items-start sm:justify-center sm:gap-10">
        <BookLengthEntry label="Longest" book={stat.longest} />
        <Separator className="sm:hidden" />
        <Separator orientation="vertical" className="hidden sm:block sm:h-40" />
        <BookLengthEntry label="Shortest" book={stat.shortest} />
      </div>
    </SlideFrame>
  );
};

export default BookLengthSlide;
