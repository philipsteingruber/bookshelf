import type { TopAuthorsStat } from "@/lib/year-in-review/year-in-review";

import SlideFrame from "../slide-frame";

interface TopAuthorsSlideProps {
  stat: TopAuthorsStat;
}

const TopAuthorsSlide = ({ stat }: TopAuthorsSlideProps): React.ReactElement => {
  const { authors, bookCount } = stat;

  return (
    <SlideFrame eyebrow={authors.length === 1 ? "Top author" : "Top authors"}>
      <ul className="flex flex-col items-center gap-2">
        {authors.map((author) => (
          <li key={author} className="text-3xl font-bold tracking-tight sm:text-5xl">
            {author}
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground text-sm sm:text-base">
        {bookCount} books finished{authors.length > 1 ? " each" : ""}
      </p>
    </SlideFrame>
  );
};

export default TopAuthorsSlide;
