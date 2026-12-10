"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { PenIcon } from "lucide-react";

import DeleteBookDialog from "@/components/books/book-details/delete-book-dialog";
import PageHeader from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { BookWithPrivacy } from "@/lib/types/book";

/** The book details page's PageHeader: the title links to Goodreads, and editing and deleting are its actions. */
const BookDetailsHeader = ({ book }: { book: BookWithPrivacy }): React.ReactElement => {
  const router = useRouter();

  return (
    <PageHeader
      title={
        <Tooltip>
          <TooltipTrigger asChild>
            <Link
              href={
                book.goodreadsUrl ??
                `https://www.goodreads.com/search?utf8=%E2%9C%93&q=${book.title}+${book.author}&search_type=books&search%5Bfield%5D=on`
              }
              target="_blank"
              className="hover:underline"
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
      }
      description={book.author}
      actions={
        <>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button onClick={() => router.push(`/books/${book.id}/edit`)}>
                <PenIcon />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Edit book details</TooltipContent>
          </Tooltip>
          <DeleteBookDialog book={book} />
        </>
      }
    />
  );
};

export default BookDetailsHeader;
