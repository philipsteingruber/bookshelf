import type { TopGenresStat } from "@/lib/year-in-review/top-genres";

import SlideFrame from "../slide-frame";

interface TopGenresSlideProps {
  stat: TopGenresStat;
}

const TopGenresSlide = ({ stat }: TopGenresSlideProps): React.ReactElement => {
  const { genres } = stat;

  return (
    <SlideFrame eyebrow={genres.length === 1 ? "Top genre" : "Top genres"}>
      <ol className="flex w-full max-w-md flex-col gap-3">
        {genres.map(({ name, bookCount }) => (
          <li key={name} className="flex flex-col items-center">
            <span className="text-3xl font-bold tracking-tight sm:text-5xl">{name}</span>
            <span className="text-muted-foreground text-sm sm:text-base">
              {bookCount} {bookCount === 1 ? "book" : "books"} finished
            </span>
          </li>
        ))}
      </ol>
    </SlideFrame>
  );
};

export default TopGenresSlide;
