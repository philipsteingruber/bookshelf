import { Badge } from "@/components/ui/badge";
import type { PrivacyGenre } from "@/lib/book";
import { cn } from "@/lib/utils";

/** A book's Genres as read-only chips. Genres come from the Calibre sync and aren't edited here. */
const BookGenres = ({
  genres,
  max,
  className,
}: {
  genres: PrivacyGenre[];
  /** Show at most this many Genres on one line, followed by a "+N" badge for the rest. Omit to show every Genre. */
  max?: number;
  className?: string;
}): React.ReactElement | null => {
  if (genres.length === 0) return null;

  const isCapped = max !== undefined;
  const names = genres.map((genre) => genre.name).sort((a, b) => a.localeCompare(b));
  const visible = isCapped ? names.slice(0, max) : names;
  const hiddenCount = names.length - visible.length;
  // A capped list names every Genre in its label, so a screen reader hears the ones behind "+N".
  const label = isCapped ? `Genres: ${names.join(", ")}` : "Genres";

  return (
    <ul
      aria-label={label}
      className={cn("flex flex-wrap gap-1.5", isCapped && "flex-nowrap overflow-hidden", className)}
    >
      {visible.map((name) => (
        <li key={name} className={isCapped ? "min-w-0" : undefined}>
          {isCapped ? (
            <Badge variant="outline" className="max-w-full">
              <span className="truncate">{name}</span>
            </Badge>
          ) : (
            <Badge variant="outline">{name}</Badge>
          )}
        </li>
      ))}
      {hiddenCount > 0 && (
        <li className="shrink-0">
          <Badge variant="outline">{`+${hiddenCount}`}</Badge>
        </li>
      )}
    </ul>
  );
};

export default BookGenres;
