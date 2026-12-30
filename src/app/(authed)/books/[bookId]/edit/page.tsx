"use client";

import { use } from "react";

import { RedirectToSignIn, useAuth } from "@clerk/nextjs";
import type { TRPCError } from "@trpc/server";

import { EditBookForm } from "@/components/book-form/edit-book-form";
import PageHeader from "@/components/layout/page-header";
import ErrorState from "@/components/shared/error-state";
import LoadingState from "@/components/shared/loading-state";
import { useBook } from "@/hooks/book";

const EditBookPage = ({ params }: { params: Promise<{ bookId: string }> }): React.ReactElement => {
  const { bookId } = use(params);

  const { book, error, isNotFound, isPending, isForbidden } = useBook(bookId);
  const { isSignedIn, isLoaded } = useAuth();

  if (!isLoaded || isPending) {
    return <LoadingState />;
  }

  if (!isSignedIn) {
    return <RedirectToSignIn />;
  }
  if (isForbidden || isNotFound) {
    const err = error as TRPCError;
    return <ErrorState code={err.code} />;
  }
  if (isNotFound || !book) {
    return <ErrorState code="NOT_FOUND" />;
  }

  return (
    <>
      <PageHeader title="Edit book" description={`Update any details of "${book.title}" that you want to change.`} />
      <div className="flex flex-col items-center justify-center">
        <EditBookForm book={book} />
      </div>
    </>
  );
};

export default EditBookPage;
