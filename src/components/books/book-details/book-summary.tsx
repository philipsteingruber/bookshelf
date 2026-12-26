"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Roughly what four lines hold at the summary's full width; anything shorter is shown whole. */
const MAX_UNCOLLAPSED_LENGTH = 320;

interface BookSummaryProps {
  summary: string;
  isCollapsible: boolean;
}

const BookSummary = ({ summary, isCollapsible }: BookSummaryProps): React.ReactElement => {
  const [isExpanded, setIsExpanded] = useState(false);
  const hasToggle = isCollapsible && summary.length > MAX_UNCOLLAPSED_LENGTH;

  return (
    <div className="flex max-w-prose flex-col items-start gap-1">
      <p
        className={cn("text-sm leading-6 text-pretty whitespace-pre-line", hasToggle && !isExpanded && "line-clamp-4")}
      >
        {summary}
      </p>
      {hasToggle && (
        <Button
          variant="link"
          size="sm"
          className="h-auto p-0"
          aria-expanded={isExpanded}
          onClick={() => setIsExpanded((expanded) => !expanded)}
        >
          {isExpanded ? "Show less" : "Show more"}
        </Button>
      )}
    </div>
  );
};

export default BookSummary;
