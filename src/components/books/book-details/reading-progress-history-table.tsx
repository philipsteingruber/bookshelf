"use client";

import { useState } from "react";

import { TrashIcon } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Book } from "@/generated/prisma/client";
import { useDialogState } from "@/hooks/ui";
import { calculatePagesFromProgress, roundToTwoDecimals } from "@/lib/book";
import { handleTRPCError } from "@/lib/common";
import {
  buildProgressHistoryRows,
  describeHistoryDeletion,
  formatRelativeDatePrecise,
  type HistoryDeletionPlan,
  type HistoryMarkerKind,
  planHistoryDeletion,
} from "@/lib/reading";
import type { ReadingProgressWithProgressSinceLast } from "@/lib/types";
import { cn } from "@/lib/utils";
import { trpc } from "@/trpc/client";

/** The label of each kind of history marker row; a new marker kind fails to compile until it has one. */
const MARKER_LABELS: Record<HistoryMarkerKind, string> = { ABANDONMENT: "Abandoned", RESTART: "Restarted" };

const ReadingProgressHistory = ({
  readingProgressHistory,
  book,
  timezone,
}: {
  readingProgressHistory: ReadingProgressWithProgressSinceLast[];
  book: Book;
  timezone: string;
}): React.ReactElement => {
  const bookHistory = readingProgressHistory.filter((entry) => entry.bookId === book.id);
  const historyRows = buildProgressHistoryRows(bookHistory, timezone);
  // Whether an entry may be deleted and what that does to the book, planned as the server plans it (ADR 0006)
  const deletionPlan = (entryId: string): HistoryDeletionPlan | null => {
    const entry = bookHistory.find((other) => other.id === entryId);
    return entry ? planHistoryDeletion(entry, { bookStatus: book.status, history: bookHistory }) : null;
  };
  const canDelete = (entryId: string): boolean => {
    const plan = deletionPlan(entryId);
    return plan !== null && "effect" in plan;
  };
  const deletionDescription = (entryId: string): string | null => {
    const plan = deletionPlan(entryId);
    return plan && "effect" in plan ? describeHistoryDeletion(plan.effect) : null;
  };

  // markerKind is set when the entry is a history marker, whose deletion follows its own rules
  const [entryToDelete, setEntryToDelete] = useState<{ id: string; markerKind?: HistoryMarkerKind } | null>(null);

  const trpcUtils = trpc.useUtils();
  const { mutate: deleteReadingProgress, isPending: isDeleting } =
    trpc.readingProgress.deleteReadingProgressInstance.useMutation({
      onSuccess: () => {
        setIsDeleteReadingProgressDialogOpen(false);
        toast.success("Progress successfully deleted");
        trpcUtils.book.getBook.invalidate(book.id);
        trpcUtils.readingProgress.getProgressHistory.invalidate(book.id);
      },
      onError: (error) => {
        handleTRPCError(error);
      },
    });

  const {
    setIsOpen: setIsDeleteReadingProgressDialogOpen,
    isOpen: isDeleteReadingProgressDialogOpen,
    handleOpenChange: handleDeleteReadingProgressDialogOpenChange,
  } = useDialogState({
    preventClose: isDeleting,
  });

  return (
    <Card
      className={cn(
        "border-primary h-full flex-2 overflow-auto border-2",
        historyRows.length <= 6 && "lg:overflow-y-hidden",
      )}
    >
      <CardHeader>
        <CardTitle className="text-lg">{`Reading progress for ${book.title}`}</CardTitle>
      </CardHeader>
      <CardContent>
        <Dialog open={isDeleteReadingProgressDialogOpen} onOpenChange={handleDeleteReadingProgressDialogOpenChange}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {entryToDelete?.markerKind
                  ? `Delete ${MARKER_LABELS[entryToDelete.markerKind]} marker?`
                  : "Delete progress?"}
              </DialogTitle>
              <DialogDescription className="flex flex-col gap-y-1">
                {entryToDelete && deletionDescription(entryToDelete.id) && (
                  <span>{deletionDescription(entryToDelete.id)}</span>
                )}
                <span className="text-destructive">This cannot be undone.</span>
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                variant={"outline"}
                disabled={isDeleting}
                onClick={() => handleDeleteReadingProgressDialogOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                variant={"destructive"}
                disabled={isDeleting || !entryToDelete}
                onClick={() => entryToDelete && deleteReadingProgress(entryToDelete.id)}
              >
                {isDeleting ? <Spinner /> : "Confirm"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="font-semibold">Date</TableHead>
              <TableHead className="font-semibold">Total progress</TableHead>
              <TableHead className="w-20 font-semibold">Progress (%)</TableHead>
              <TableHead className="hidden font-semibold md:table-cell">Progress (pages)</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {historyRows.toReversed().map((row) => {
              if (row.type === "marker") {
                // Deleting a marker follows its own rules (ADR 0006): the button shows only where they allow it
                return (
                  <TableRow key={row.id}>
                    <TableCell className="py-0.5 font-semibold">{formatRelativeDatePrecise(row.createdAt)}</TableCell>
                    <TableCell className="py-0.5 text-center">
                      <Badge variant="secondary">{MARKER_LABELS[row.kind]}</Badge>
                    </TableCell>
                    <TableCell className="w-20 py-0.5" />
                    <TableCell className="hidden py-0.5 md:table-cell" />
                    <TableCell className="py-0.5">
                      {canDelete(row.id) && (
                        <Button
                          variant={"destructive"}
                          size={"icon"}
                          aria-label={`Delete ${MARKER_LABELS[row.kind]} marker`}
                          onClick={() => {
                            setEntryToDelete({ id: row.id, markerKind: row.kind });
                            setIsDeleteReadingProgressDialogOpen(true);
                          }}
                        >
                          <TrashIcon />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              }

              const { entry } = row;
              return (
                <TableRow key={entry.id}>
                  <TableCell className="py-0.5 font-semibold">{formatRelativeDatePrecise(entry.createdAt)}</TableCell>
                  <TableCell className="py-0.5 text-center font-semibold">
                    {roundToTwoDecimals(entry.progress)}
                  </TableCell>
                  <TableCell className="w-20 py-0.5 text-center tabular-nums">
                    {roundToTwoDecimals(entry.progressSinceLast)}
                  </TableCell>
                  <TableCell className="hidden py-0.5 text-center md:table-cell">
                    {book.pageCount ? calculatePagesFromProgress(entry.progressSinceLast, book.pageCount) : "—"}
                  </TableCell>
                  <TableCell className="py-0.5">
                    <Button
                      variant={"destructive"}
                      size={"icon"}
                      onClick={() => {
                        setEntryToDelete({ id: entry.id });
                        setIsDeleteReadingProgressDialogOpen(true);
                      }}
                    >
                      <TrashIcon />
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
};

export default ReadingProgressHistory;
