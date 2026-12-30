"use client";

import React from "react";
import Image from "next/image";
import Link from "next/link";

import ReactMarkdown from "react-markdown";

import BookCoverFallback from "@/components/shared/book-cover-fallback";
import { Badge } from "@/components/ui/badge";
import { useImageError } from "@/hooks/ui";
import { cn } from "@/lib/utils";

export type RecommendationBook = {
  title: string;
  author: string;
  reason: string;
  type?: "safe" | "standard" | "stretch" | "risky";
  coverUrl: string | null;
  pageCount: number | null;
  inLibrary?: boolean;
};

type StyleConfig = {
  card: string;
  border: string;
  divider: string;
};

type Status = "success" | "warning" | "destructive";

// The one place a pick type is tied to a status token; the card and its badge both read their colours from it.
const PICK_TYPES: Record<
  Exclude<NonNullable<RecommendationBook["type"]>, "standard">,
  { label: string; status: Status }
> = {
  safe: { label: "Safe pick", status: "success" },
  stretch: { label: "Stretch pick", status: "warning" },
  risky: { label: "Risky pick", status: "destructive" },
};

// Full class strings, not interpolated, so Tailwind can find them.
const STATUS_STYLES: Record<Status, StyleConfig & { badge: string }> = {
  success: {
    card: "bg-success/10",
    border: "border-success/40",
    divider: "border-success/25",
    badge: "border-success/40 bg-success/15 text-success",
  },
  warning: {
    card: "bg-warning/10",
    border: "border-warning/40",
    divider: "border-warning/25",
    badge: "border-warning/40 bg-warning/15 text-warning",
  },
  destructive: {
    card: "bg-destructive/10",
    border: "border-destructive/40",
    divider: "border-destructive/25",
    badge: "border-destructive/40 bg-destructive/15 text-destructive",
  },
};

const STANDARD_STYLE: StyleConfig = {
  card: "bg-card",
  border: "border-border",
  divider: "border-border",
};

const getPickStyle = (type: RecommendationBook["type"]): StyleConfig => {
  if (!type) return CONVERSATIONAL_STYLE;
  if (type === "standard") return STANDARD_STYLE;
  return STATUS_STYLES[PICK_TYPES[type].status];
};

/* eslint-disable no-restricted-syntax -- The blue conversational style is kept until it is restyled onto Theme tokens. */
const CONVERSATIONAL_STYLE: StyleConfig = {
  card: "bg-blue-50 dark:bg-blue-950/30",
  border: "border-blue-300 dark:border-blue-800",
  divider: "border-blue-200 dark:border-blue-800",
};
/* eslint-enable no-restricted-syntax */

interface RecommendationCardProps {
  recommendation: RecommendationBook;
}

export const RecommendationCard = ({ recommendation }: RecommendationCardProps): React.ReactElement => {
  const styles = getPickStyle(recommendation.type);
  const { imageError, handleImageError } = useImageError(recommendation.coverUrl);
  const showFallback = !recommendation.coverUrl || imageError;
  const pick = recommendation.type && recommendation.type !== "standard" ? PICK_TYPES[recommendation.type] : null;
  const goodreadsUrl = `https://www.goodreads.com/search?utf8=%E2%9C%93&q=${encodeURIComponent(recommendation.title)}+${encodeURIComponent(recommendation.author)}&search_type=books&search%5Bfield%5D=on`;

  return (
    <div className={cn("flex flex-col overflow-hidden rounded-lg border", styles.card, styles.border)}>
      <div className="relative h-36 w-full">
        {showFallback ? (
          <BookCoverFallback size="sm" title={recommendation.title} />
        ) : (
          <Image
            src={recommendation.coverUrl!}
            alt={`Cover of ${recommendation.title}`}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            className="object-cover"
            onError={handleImageError}
          />
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1 p-3">
        <Badge
          variant="outline"
          className={cn(
            "self-start rounded px-1.5 py-0.5 text-[0.65rem] font-semibold tracking-wide uppercase",
            pick ? STATUS_STYLES[pick.status].badge : "invisible",
          )}
          {...(!pick && { "aria-hidden": true, "data-testid": "badge-placeholder" })}
        >
          {pick?.label ?? "placeholder"}
        </Badge>
        {recommendation.inLibrary && (
          <Badge
            variant="secondary"
            className="self-start rounded px-1.5 py-0.5 text-[0.65rem] font-semibold tracking-wide uppercase"
          >
            In your library
          </Badge>
        )}
        <Link
          href={goodreadsUrl}
          target="_blank"
          rel="noopener noreferrer"
          // eslint-disable-next-line no-restricted-syntax -- Blue link matches the conversational style above until both are restyled.
          className="text-sm leading-tight font-semibold text-blue-700 underline hover:text-blue-900 dark:text-blue-400"
        >
          {recommendation.title}
        </Link>
        <span className="text-muted-foreground text-xs">{recommendation.author}</span>
        <span className="text-muted-foreground text-xs">
          {recommendation.pageCount !== null ? `${recommendation.pageCount} pages` : "—"}
        </span>
        <div className={cn("text-muted-foreground mt-auto border-t pt-2 text-xs leading-relaxed", styles.divider)}>
          <ReactMarkdown
            components={{
              p: ({ children }) => <p className="mb-1 last:mb-0">{children}</p>,
              strong: ({ children }) => <strong className="text-foreground font-semibold">{children}</strong>,
              ul: ({ children }) => <ul className="my-1 ml-3 list-disc space-y-0.5">{children}</ul>,
              li: ({ children }) => <li>{children}</li>,
              h2: ({ children }) => <p className="text-foreground mt-1 font-semibold">{children}</p>,
              h3: ({ children }) => <p className="text-foreground mt-1 font-semibold">{children}</p>,
            }}
          >
            {recommendation.reason}
          </ReactMarkdown>
        </div>
      </div>
    </div>
  );
};
