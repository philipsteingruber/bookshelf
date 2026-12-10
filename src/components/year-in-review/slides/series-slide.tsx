import { truncateNames } from "@/lib/year-in-review/named-list";
import type { SeriesStat } from "@/lib/year-in-review/series";

import SlideFrame from "../slide-frame";

/** The most series named per list; the rest are summed up as "+N more" so the slide fits a phone. */
const NAMED_SERIES_LIMIT = 3;

interface SeriesListProps {
  label: string;
  names: string[];
}

const SeriesList = ({ label, names }: SeriesListProps): React.ReactElement => {
  const { named, more } = truncateNames(names, NAMED_SERIES_LIMIT);

  return (
    <div className="flex flex-1 flex-col items-center gap-2">
      <span className="text-5xl font-bold tracking-tight sm:text-6xl">{names.length}</span>
      <span className="text-muted-foreground text-sm sm:text-base">series {label}</span>
      <ul className="flex flex-col items-center gap-1">
        {named.map((name) => (
          <li key={name} className="text-lg font-semibold sm:text-xl">
            {name}
          </li>
        ))}
        {more && <li className="text-muted-foreground text-sm">{more}</li>}
      </ul>
    </div>
  );
};

interface SeriesSlideProps {
  stat: SeriesStat;
}

const SeriesSlide = ({ stat }: SeriesSlideProps): React.ReactElement => {
  return (
    <SlideFrame eyebrow="Series">
      <div className="flex w-full max-w-lg flex-col gap-8 sm:flex-row sm:items-start">
        <SeriesList label="started" names={stat.started} />
        <SeriesList label="completed" names={stat.completed} />
      </div>
    </SlideFrame>
  );
};

export default SeriesSlide;
