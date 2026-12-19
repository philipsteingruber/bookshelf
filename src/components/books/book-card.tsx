"use client";

import Image from "next/image";
import Link from "next/link";

import BookCoverFallback from "@/components/books/book-cover-fallback";
import BookGenres from "@/components/books/book-genres";
import PrivateBadge from "@/components/books/private-badge";
import { useImageError } from "@/hooks/ui";
import type { BookWithPrivacy } from "@/lib/types/book";
import { formatSeriesIndex } from "@/lib/book";
import { BOOK_COVER_PLACEHOLDER_URL } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { trpc } from "@/trpc/client";

import { Card, CardContent } from "../ui/card";
import { StarRating } from "../ui/star-rating";

import ReadingStatusDialog from "./book-details/reading-status-dialog";

/** How many Genres a card shows before folding the rest into a "+N" badge. */
export const CARD_GENRE_LIMIT = 2;

/** The Genre limit on a card too narrow for CARD_GENRE_LIMIT badges to show their names whole. */
export const NARROW_CARD_GENRE_LIMIT = 1;

interface BookCardProps {
  book: BookWithPrivacy;
  showStatusButton: boolean;
  showRating?: boolean;
  showGenres?: boolean;
  className?: string;
  preload?: boolean;
  orientation?: "horizontal" | "vertical";
}

const BookCard = ({
  book,
  showStatusButton,
  showRating = false,
  showGenres = false,
  className,
  preload,
  orientation = "vertical",
}: BookCardProps): React.ReactElement => {
  const { imageError, handleImageError } = useImageError(book.coverUrl);
  const coverUrl = book.coverUrl || BOOK_COVER_PLACEHOLDER_URL;

  const utils = trpc.useUtils();
  const handleMouseEnter = (): void => {
    utils.book.getBook.prefetch(book.id);
  };

  return (
    // The title link stretches over the whole card, so the status button can sit above it instead of inside it
    <Card
      onMouseEnter={handleMouseEnter}
      className={cn("hover:bg-card/80 relative overflow-hidden rounded-md border-2 p-0", className)}
    >
      <CardContent className={cn("m-0 flex h-full w-full gap-y-2 p-0", orientation === "vertical" ? "flex-col" : null)}>
        <div className="from-muted to-secondary relative aspect-10/16 w-full bg-linear-to-br">
          {imageError ? (
            <BookCoverFallback size="md" title={book.title} />
          ) : (
            <Image
              src={coverUrl}
              alt={book.title}
              fill
              sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
              style={{ objectFit: "cover" }}
              preload={preload}
              placeholder="blur"
              blurDataURL="data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNDAwIiBoZWlnaHQ9IjYwMCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwJSIgeTE9IjAlIiB4Mj0iMTAwJSIgeTI9IjEwMCUiPjxzdG9wIG9mZnNldD0iMCUiIHN0eWxlPSJzdG9wLWNvbG9yOiNmMWY1ZjkiLz48c3RvcCBvZmZzZXQ9IjEwMCUiIHN0eWxlPSJzdG9wLWNvbG9yOiNlMmU4ZjAiLz48L2xpbmVhckdyYWRpZW50PjwvZGVmcz48cmVjdCB3aWR0aD0iNDAwIiBoZWlnaHQ9IjYwMCIgZmlsbD0idXJsKCNnKSIvPjwvc3ZnPg=="
              onError={handleImageError}
            />
          )}
          {book.privacy.isPrivate && <PrivateBadge className="absolute top-2 left-2 shadow-sm" />}
        </div>
        <div className="mt-2 flex min-h-[108px] flex-col gap-y-1 px-2 pb-4">
          <Link
            href={`/books/${book.id}`}
            className="block truncate text-base font-semibold after:absolute after:inset-0"
          >{`${book.title} ${book.title !== book.titleSort ? `(${book.titleSort})` : ""}`}</Link>
          <p className="truncate font-serif text-sm">{book.author}</p>
          <p
            className={cn(
              "text-muted-foreground truncate font-serif text-sm font-light italic",
              showStatusButton && "h-[25px]",
            )}
          >
            {book.series?.name && book.seriesIndex
              ? `${book.series.name} #${formatSeriesIndex(book.seriesIndex)}`
              : "\u00A0"}
          </p>
          {showGenres && (
            // Reserved even when empty, so cards in a grid row keep one height and late-synced Genres don't shift it.
            // The row's own width picks the list: two badges need about 12rem before short names truncate.
            <div data-testid="genre-row" className="@container h-[22px]">
              <div data-testid="genre-list-narrow" className="@min-[12rem]:hidden">
                <BookGenres genres={book.genres} max={NARROW_CARD_GENRE_LIMIT} />
              </div>
              <div data-testid="genre-list-wide" className="hidden @min-[12rem]:block">
                <BookGenres genres={book.genres} max={CARD_GENRE_LIMIT} />
              </div>
            </div>
          )}
          {showRating && (
            <div className="h-[20px]">
              {book.rating !== null && <StarRating value={book.rating} onChange={() => {}} readOnly />}
            </div>
          )}
          {showStatusButton && (
            <div className="flex items-center justify-between">
              {/* Raised above the title link's overlay so clicks reach the button */}
              <ReadingStatusDialog book={book} triggerClassName="relative z-10 w-24 rounded-sm" />
              <span
                className={cn(
                  "text-muted-foreground pr-2 font-serif text-sm font-light",
                  !book.pageCount && "invisible",
                )}
              >
                {book.pageCount} pages
              </span>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

export default BookCard;
