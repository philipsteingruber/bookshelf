"use client";

import { toast } from "sonner";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { PrivacyMode } from "@/generated/prisma/enums";
import type { BookWithPrivacy } from "@/lib/types/book";
import { trpc } from "@/trpc/client";

const PRIVACY_MODE_LABELS: Record<PrivacyMode, string> = {
  AUTOMATIC: "Automatic",
  PRIVATE: "Private",
  PUBLIC: "Public",
};

const isPrivacyMode = (value: string): value is PrivacyMode => value in PRIVACY_MODE_LABELS;

const describePrivacy = (book: BookWithPrivacy): string => {
  if (book.privacyMode === "PRIVATE") return "Marked private: doesn't count toward your reading stats.";
  if (book.privacyMode === "PUBLIC") return "Marked public: always counts, whatever its Genres.";
  if (book.privacy.privateGenre) {
    return `Private because of the Private Genre "${book.privacy.privateGenre}".`;
  }
  return "Follows its Genres: public unless it has a Private Genre.";
};

const BookPrivacyControl = ({ book }: { book: BookWithPrivacy }): React.ReactElement => {
  const trpcUtils = trpc.useUtils();
  const {
    mutate: setPrivacy,
    isPending,
    variables,
  } = trpc.book.setPrivacy.useMutation({
    onSuccess: ({ privacyMode }) => {
      toast.success(`Privacy set to ${PRIVACY_MODE_LABELS[privacyMode]}`);
      // Privacy feeds the dashboard lists, stats, goal and Year in Review as well as
      // the book itself, so refetch everything rather than guess which queries moved.
      trpcUtils.invalidate();
    },
    onError: () => {
      toast.error("Failed to update privacy");
    },
  });

  // Show the requested mode while the mutation is in flight; fall back to the saved mode otherwise
  // (including after an error), so there is no local state to keep in sync with the query.
  const shownMode = isPending && variables ? variables.privacyMode : book.privacyMode;

  const handleValueChange = (value: string): void => {
    // Radix reports "" when the active item is clicked again; a book always has a mode, so ignore it.
    if (!isPrivacyMode(value) || value === book.privacyMode) return;
    setPrivacy({ bookId: book.id, privacyMode: value });
  };

  return (
    <div className="flex w-full flex-col gap-y-1">
      <span className="text-sm font-semibold" id={`privacy-label-${book.id}`}>
        Privacy
      </span>
      <ToggleGroup
        type="single"
        variant="outline"
        value={shownMode}
        onValueChange={handleValueChange}
        disabled={isPending}
        aria-labelledby={`privacy-label-${book.id}`}
        className="w-full"
      >
        {Object.values(PrivacyMode).map((mode) => (
          <ToggleGroupItem key={mode} value={mode} className="flex-1 cursor-pointer">
            {PRIVACY_MODE_LABELS[mode]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <p className="text-muted-foreground text-xs">{describePrivacy(book)}</p>
    </div>
  );
};

export default BookPrivacyControl;
