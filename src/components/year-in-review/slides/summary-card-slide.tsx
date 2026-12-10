"use client";

import { useState } from "react";
import Image from "next/image";

import { AlertCircleIcon, Copy, Download } from "lucide-react";
import { toast } from "sonner";

import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  parseSummaryCardFormat,
  SUMMARY_CARD_FORMATS,
  type SummaryCardFormat,
  summaryCardPath,
} from "@/lib/year-in-review/summary-card-format";
import { cn } from "@/lib/utils";

import SlideFrame from "../slide-frame";

interface SummaryCardSlideProps {
  year: number;
}

interface SummaryCardPreviewProps {
  year: number;
  format: SummaryCardFormat;
}

type ImageState = "loading" | "loaded" | "error";

const FORMAT_LABELS: Record<SummaryCardFormat, string> = {
  square: "Square",
  portrait: "Portrait",
};

const PREVIEW_CLASSES: Record<SummaryCardFormat, string> = {
  square: "aspect-square max-w-sm sm:max-w-md",
  portrait: "aspect-[9/16] max-w-[14rem] sm:max-w-[18rem]",
};

const PREVIEW_SIZES: Record<SummaryCardFormat, string> = {
  square: "(min-width: 640px) 28rem, 24rem",
  portrait: "(min-width: 640px) 18rem, 14rem",
};

const canCopyImages = (): boolean =>
  typeof ClipboardItem !== "undefined" &&
  typeof navigator.clipboard?.write === "function" &&
  (typeof ClipboardItem.supports !== "function" || ClipboardItem.supports("image/png"));

const fetchCardBlob = async (url: string): Promise<Blob> => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Summary Card request failed with ${response.status}`);
  return response.blob();
};

/** One format's card image with Download and Copy image. Keyed by format, so switching resets the load state. */
const SummaryCardPreview = ({ year, format }: SummaryCardPreviewProps): React.ReactElement => {
  const [imageState, setImageState] = useState<ImageState>("loading");
  const [isCopying, setIsCopying] = useState(false);
  const cardUrl = summaryCardPath(year, format);
  const fileName = format === "square" ? `year-in-review-${year}.png` : `year-in-review-${year}-${format}.png`;

  const handleCopy = async (): Promise<void> => {
    if (!canCopyImages()) {
      toast.error("Your browser can't copy images. Use Download instead.");
      return;
    }

    setIsCopying(true);
    try {
      // The blob is passed as a promise so the clipboard write starts within the click (Safari requires it)
      await navigator.clipboard.write([new ClipboardItem({ "image/png": fetchCardBlob(cardUrl) })]);
      toast.success("Summary Card copied. Paste it anywhere.");
    } catch (error) {
      console.error("Failed to copy Summary Card", error);
      toast.error("Couldn't copy the Summary Card. Try Download instead.");
    } finally {
      setIsCopying(false);
    }
  };

  return (
    <>
      <div className={cn("relative w-full", PREVIEW_CLASSES[format])}>
        {imageState === "loading" && <Skeleton className="absolute inset-0 rounded-lg" />}
        {imageState === "error" ? (
          <div className="flex h-full items-center justify-center">
            <Alert variant="destructive">
              <AlertCircleIcon />
              <AlertTitle>Couldn&apos;t load the Summary Card.</AlertTitle>
            </Alert>
          </div>
        ) : (
          // unoptimized: the image optimizer fetches without the reader's session, so the card must load directly
          <Image
            src={cardUrl}
            alt={`${FORMAT_LABELS[format]} Summary Card for ${year}`}
            fill
            unoptimized
            sizes={PREVIEW_SIZES[format]}
            className="rounded-lg object-contain"
            onLoad={() => setImageState("loaded")}
            onError={() => setImageState("error")}
          />
        )}
      </div>
      {imageState !== "error" && (
        <div className="flex flex-wrap justify-center gap-3">
          <Button asChild>
            <a href={cardUrl} download={fileName}>
              <Download />
              Download
            </a>
          </Button>
          <Button variant="outline" onClick={handleCopy} disabled={isCopying}>
            <Copy />
            {isCopying ? "Copying..." : "Copy image"}
          </Button>
        </div>
      )}
    </>
  );
};

/** The Story's last slide: the Summary Card in the chosen format, with Download and Copy image actions. */
const SummaryCardSlide = ({ year }: SummaryCardSlideProps): React.ReactElement => {
  const [format, setFormat] = useState<SummaryCardFormat>("square");

  const handleFormatChange = (value: string): void => {
    // Radix reports "" when the active item is clicked again; a card always has a format, so ignore it.
    const next = parseSummaryCardFormat(value);
    if (next) setFormat(next);
  };

  return (
    <SlideFrame eyebrow="Your year in one card">
      <ToggleGroup
        type="single"
        variant="outline"
        value={format}
        onValueChange={handleFormatChange}
        aria-label="Summary Card format"
      >
        {SUMMARY_CARD_FORMATS.map((option) => (
          <ToggleGroupItem key={option} value={option} className="cursor-pointer px-4">
            {FORMAT_LABELS[option]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <SummaryCardPreview key={format} year={year} format={format} />
    </SlideFrame>
  );
};

export default SummaryCardSlide;
