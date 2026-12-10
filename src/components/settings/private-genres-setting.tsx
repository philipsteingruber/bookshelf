"use client";

import { useState } from "react";

import { EyeOffIcon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { MultiSelect } from "@/components/ui/multi-select";
import { Spinner } from "@/components/ui/spinner";
import { useDialogState } from "@/hooks/ui";
import { handleTRPCError } from "@/lib/common";
import { trpc } from "@/trpc/client";

type GenreOption = { id: string; name: string; isPrivate: boolean };

const PrivateGenresSetting = (): React.ReactElement => {
  const utils = trpc.useUtils();
  const { data, isPending: isLoadingGenres } = trpc.user.getGenres.useQuery();

  const { mutate: savePrivateGenres, isPending: isSaving } = trpc.user.setPrivateGenres.useMutation({
    onSuccess: () => {
      toast.success("Private Genres saved");
      // Automatic books change privacy with their Genres, and privacy feeds book lists,
      // badges, the dashboard and every stat, so refetch everything rather than guess.
      utils.invalidate();
      setIsOpen(false);
    },
    onError: (error) => {
      handleTRPCError(error);
    },
  });

  const { isOpen, handleOpenChange, setIsOpen } = useDialogState({ preventClose: isSaving });

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline" className="cursor-pointer" aria-label="Private Genres">
          <EyeOffIcon />
          <span className="hidden 2xl:inline">Private Genres</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Private Genres</DialogTitle>
          <DialogDescription>
            Books with a Private Genre are private unless you&apos;ve marked them Public. Books you&apos;ve marked
            Private or Public yourself are not affected. Private reading doesn&apos;t count toward your stats.
          </DialogDescription>
        </DialogHeader>
        {isLoadingGenres || !data ? (
          <Spinner />
        ) : (
          // Mounted only while the dialog is open, so each opening starts from the saved selection.
          <PrivateGenresForm
            genres={data.genres}
            isSaving={isSaving}
            onSave={(genreIds) => savePrivateGenres({ genreIds })}
          />
        )}
      </DialogContent>
    </Dialog>
  );
};

const PrivateGenresForm = ({
  genres,
  isSaving,
  onSave,
}: {
  genres: GenreOption[];
  isSaving: boolean;
  onSave: (genreIds: string[]) => void;
}): React.ReactElement => {
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    genres.filter((genre) => genre.isPrivate).map((genre) => genre.id),
  );

  if (genres.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        No Genres yet. They are imported from your ebook library by the Calibre sync.
      </p>
    );
  }

  return (
    <>
      <MultiSelect
        options={genres.map((genre) => ({ value: genre.id, label: genre.name }))}
        value={selectedIds}
        onChange={setSelectedIds}
        placeholder="No Private Genres"
        searchPlaceholder="Search Genres…"
        emptyMessage="No matching Genre."
        disabled={isSaving}
      />
      <DialogFooter>
        <Button onClick={() => onSave(selectedIds)} disabled={isSaving} className="cursor-pointer">
          {isSaving ? <Spinner /> : "Save"}
        </Button>
      </DialogFooter>
    </>
  );
};

export default PrivateGenresSetting;
