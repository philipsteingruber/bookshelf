"use client";

import { Star } from "lucide-react";
import { type KeyboardEvent, useRef, useState } from "react";

import { RATING_MAX, RATING_STEP } from "@/lib/schemas/rating";
import { cn } from "@/lib/utils";

const STAR_COUNT = RATING_MAX;
const OPTIONS = Array.from({ length: RATING_MAX / RATING_STEP }, (_, i) => (i + 1) * RATING_STEP);

const starLabel = (value: number): string => `${value} ${value === 1 ? "star" : "stars"}`;

/** How much of star `index` (0-based) is filled for `rating`: 0, a half, or 1. */
const fillOf = (rating: number, index: number): number => Math.min(Math.max(rating - index, 0), 1);

function StarShape({ fill }: { fill: number }): React.ReactElement {
  return (
    <span className="relative inline-block size-[18px]">
      <Star aria-hidden className="absolute inset-0 size-full fill-gray-300 stroke-none dark:fill-gray-600" />
      <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
        <Star aria-hidden className="size-[18px] fill-amber-500 stroke-none" />
      </span>
    </span>
  );
}

interface StarRatingProps {
  value: number | null;
  onChange: (value: number | null) => void;
  readOnly?: boolean;
}

/**
 * Five stars rated in half steps. Each star is two choices: its left half gives a
 * half star, its right half the whole star. Choosing the current rating clears it;
 * the arrow keys move the rating by a half star.
 */
export function StarRating({ value, onChange, readOnly = false }: StarRatingProps): React.ReactElement {
  const [hovered, setHovered] = useState<number | null>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const shown = hovered ?? value ?? 0;

  if (readOnly) {
    return (
      <span role="img" aria-label={`${value ?? 0} out of ${STAR_COUNT} stars`} className="inline-flex gap-px">
        {Array.from({ length: STAR_COUNT }, (_, i) => (
          <StarShape key={i} fill={fillOf(value ?? 0, i)} />
        ))}
      </span>
    );
  }

  const choose = (option: number): void => {
    onChange(option === value ? null : option);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const step = { ArrowRight: RATING_STEP, ArrowUp: RATING_STEP, ArrowLeft: -RATING_STEP, ArrowDown: -RATING_STEP }[
      event.key
    ];
    if (step === undefined) return;
    event.preventDefault();
    const next = (value ?? 0) + step;
    if (next < RATING_STEP || next > RATING_MAX) return;
    onChange(next);
    optionRefs.current[OPTIONS.indexOf(next)]?.focus();
  };

  // One tab stop for the group: the chosen rating, or the first option when unrated.
  const tabStop = value ?? OPTIONS[0];

  return (
    <div
      role="radiogroup"
      aria-label="Rating"
      className="inline-flex gap-px"
      onKeyDown={handleKeyDown}
      onMouseLeave={() => setHovered(null)}
    >
      {Array.from({ length: STAR_COUNT }, (_, i) => (
        <span key={i} className="relative inline-flex">
          <StarShape fill={fillOf(shown, i)} />
          {[i + RATING_STEP, i + 1].map((option, half) => (
            <button
              key={option}
              ref={(el) => {
                optionRefs.current[OPTIONS.indexOf(option)] = el;
              }}
              type="button"
              role="radio"
              aria-checked={option === value}
              aria-label={starLabel(option)}
              tabIndex={option === tabStop ? 0 : -1}
              className={cn(
                "absolute inset-y-0 w-1/2 cursor-pointer rounded-sm focus-visible:outline-2 focus-visible:outline-amber-500",
                half === 0 ? "left-0" : "right-0",
              )}
              onMouseEnter={() => setHovered(option)}
              onClick={() => choose(option)}
            />
          ))}
        </span>
      ))}
    </div>
  );
}
