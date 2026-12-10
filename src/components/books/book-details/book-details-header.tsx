"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { PenIcon } from "lucide-react";

import BookGenres from "@/components/books/book-details/book-genres";
import DeleteBookDialog from "@/components/books/book-details/delete-book-dialog";
import PrivateBadge from "@/components/books/private-badge";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatSeriesIndex } from "@/lib/book";
import type { BookWithPrivacy } from "@/lib/types/book";

const BookDetailsHeader = ({ book, className }: { book: BookWithPrivacy; className?: string }): React.ReactElement => {
  const router = useRouter();

  return (
    <div className={className}>
      {book.series?.name && book.seriesIndex && (
        <p className="font-serif text-sm font-light italic">{`${book.series.name} #${formatSeriesIndex(book.seriesIndex)}`}</p>
      )}
      <div className="flex w-full items-center justify-between gap-x-4">
        <Tooltip>
          <TooltipTrigger asChild>
            <Link
              href={
                book.goodreadsUrl ??
                `https://www.goodreads.com/search?utf8=%E2%9C%93&q=${book.title}+${book.author}&search_type=books&search%5Bfield%5D=on`
              }
              target="_blank"
              className="w-fit font-serif text-4xl font-semibold whitespace-nowrap hover:underline"
            >
              {book.title}
            </Link>
          </TooltipTrigger>
          <TooltipContent>
            <p>
              {book.goodreadsUrl
                ? `View "${book.title}" on GoodReads`
                : `Search "${book.title} ${book.author}" on GoodReads`}
            </p>
          </TooltipContent>
        </Tooltip>
        <div className="flex gap-x-4">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button onClick={() => router.push(`/books/${book.id}/edit`)}>
                <PenIcon />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Edit book details</TooltipContent>
          </Tooltip>
          <DeleteBookDialog book={book} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-serif text-xl italic">{book.author}</span>
        {book.privacy.isPrivate && <PrivateBadge />}
      </div>
      <BookGenres genres={book.genres} className="mt-2" />
    </div>
  );
};

export default BookDetailsHeader;
