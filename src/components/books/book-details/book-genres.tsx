import { Badge } from "@/components/ui/badge";
import type { PrivacyGenre } from "@/lib/book";
import { cn } from "@/lib/utils";

/** A book's Genres as read-only chips. Genres come from the Calibre sync and aren't edited here. */
const BookGenres = ({
  genres,
  className,
}: {
  genres: PrivacyGenre[];
  className?: string;
}): React.ReactElement | null => {
  if (genres.length === 0) return null;

  const names = genres.map((genre) => genre.name).sort((a, b) => a.localeCompare(b));

  return (
    <ul aria-label="Genres" className={cn("flex flex-wrap gap-1.5", className)}>
      {names.map((name) => (
        <li key={name}>
          <Badge variant="outline">{name}</Badge>
        </li>
      ))}
    </ul>
  );
};

export default BookGenres;
