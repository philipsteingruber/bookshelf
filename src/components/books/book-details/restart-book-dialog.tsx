"use client";

import { RotateCcwIcon } from "lucide-react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type { Book } from "@/generated/prisma/client";
import { useDialogState } from "@/hooks/ui";
import { isRestartable } from "@/lib/book";
import { handleTRPCError } from "@/lib/common";
import { trpc } from "@/trpc/client";

interface RestartBookDialogProps {
  book: Pick<Book, "id" | "title" | "status">;
}

/** The Restart action for an unfinished (DNF or Reading) book, behind a confirmation; nothing for other books. */
const RestartBookDialog = ({ book }: RestartBookDialogProps): React.ReactElement | null => {
  const trpcUtils = trpc.useUtils();
  const { mutate: restartBook, isPending: isRestarting } = trpc.book.restartBook.useMutation({
    onSuccess: () => {
      setIsOpen(false);
      toast.success(`Restarted ${book.title}`);
      // A Restart moves the book's status, progress and history, which feed the lists, stats and goal too
      trpcUtils.invalidate();
    },
    onError: (error) => {
      handleTRPCError(error);
    },
  });

  const { isOpen, setIsOpen, handleOpenChange } = useDialogState({ preventClose: isRestarting });

  if (!isRestartable(book.status)) return null;

  return (
    <AlertDialog open={isOpen} onOpenChange={handleOpenChange}>
      <AlertDialogTrigger asChild>
        <Button variant="outline" className="h-8 w-full cursor-pointer rounded-md">
          <RotateCcwIcon />
          Restart
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{`Restart '${book.title}'?`}</AlertDialogTitle>
          <AlertDialogDescription>
            Its progress goes back to 0% and it becomes Reading again, so you can log progress from the start. Your
            earlier reading keeps counting toward your reading stats, and pages you read again count again.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isRestarting}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={isRestarting}
            onClick={(event) => {
              // Stay open until the Restart is saved, so a failure can be retried
              event.preventDefault();
              restartBook({ bookId: book.id });
            }}
          >
            {isRestarting ? <Spinner /> : "Restart book"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

export default RestartBookDialog;
