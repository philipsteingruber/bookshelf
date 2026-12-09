"use client";

import { useState } from "react";
import Image from "next/image";

import { AlertCircleIcon, Copy, Download } from "lucide-react";
import { toast } from "sonner";

import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

import SlideFrame from "../slide-frame";

interface SummaryCardSlideProps {
  year: number;
}

type ImageState = "loading" | "loaded" | "error";

const canCopyImages = (): boolean =>
  typeof ClipboardItem !== "undefined" &&
  typeof navigator.clipboard?.write === "function" &&
  (typeof ClipboardItem.supports !== "function" || ClipboardItem.supports("image/png"));

const fetchCardBlob = async (url: string): Promise<Blob> => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Summary Card request failed with ${response.status}`);
  return response.blob();
};

/** The Story's last slide: the Summary Card image with Download and Copy image actions. */
const SummaryCardSlide = ({ year }: SummaryCardSlideProps): React.ReactElement => {
  const [imageState, setImageState] = useState<ImageState>("loading");
  const [isCopying, setIsCopying] = useState(false);
  const cardUrl = `/api/year-in-review/${year}/summary-card`;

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
    <SlideFrame eyebrow="Your year in one card">
      <div className="relative aspect-square w-full max-w-sm sm:max-w-md">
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
            alt={`Summary Card for ${year}`}
            fill
            unoptimized
            sizes="(min-width: 640px) 28rem, 24rem"
            className="rounded-lg object-contain"
            onLoad={() => setImageState("loaded")}
            onError={() => setImageState("error")}
          />
        )}
      </div>
      {imageState !== "error" && (
        <div className="flex flex-wrap justify-center gap-3">
          <Button asChild>
            <a href={cardUrl} download={`year-in-review-${year}.png`}>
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
    </SlideFrame>
  );
};

export default SummaryCardSlide;
