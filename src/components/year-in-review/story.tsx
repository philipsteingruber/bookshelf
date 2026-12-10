"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

import {
  Carousel,
  type CarouselApi,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel";
import type { YearInReview } from "@/lib/year-in-review/year-in-review";

import {
  goTo,
  hold,
  initialPlayback,
  isPlaying,
  type PlaybackContext,
  type PlaybackState,
  release,
  slideDuration,
  slideProgress,
  tick,
  togglePause,
} from "./playback";
import { storySlides } from "./slides";
import { spaceTogglesPause, STORY_NAVIGATION_ATTRIBUTE } from "./story-keys";
import StoryProgress from "./story-progress";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

const subscribeToReducedMotion = (onChange: () => void): (() => void) => {
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};

const prefersReducedMotionNow = (): boolean => window.matchMedia(REDUCED_MOTION_QUERY).matches;

// The server can't know the preference, so it renders paused and nothing moves before hydration.
const prefersReducedMotionOnServer = (): boolean => true;

interface StoryProps {
  review: YearInReview;
}

/**
 * The Story: plays on its own with a progress bar per slide, and stops on the Summary Card. Press and hold or the
 * space bar pause it; swipe, arrows and keyboard still move between slides. Starts paused under reduced motion.
 */
const Story = ({ review }: StoryProps): React.ReactElement => {
  const slides = useMemo(
    () =>
      storySlides
        .map((slide) => ({ key: slide.key, duration: slideDuration(slide), content: slide.render(review) }))
        .filter((slide) => slide.content != null),
    [review],
  );
  const prefersReducedMotion = useSyncExternalStore(
    subscribeToReducedMotion,
    prefersReducedMotionNow,
    prefersReducedMotionOnServer,
  );
  const context = useMemo<PlaybackContext>(
    () => ({ durations: slides.map((slide) => slide.duration), prefersReducedMotion }),
    [slides, prefersReducedMotion],
  );

  const [api, setApi] = useState<CarouselApi>();
  const [playback, setPlayback] = useState<PlaybackState>(initialPlayback);
  const playing = isPlaying(playback, context);

  // Effect: a running clock is outside React, and no event fires while the reader just watches. One animation
  // frame loop runs only while playing and feeds elapsed time into the pure `tick`.
  useEffect(() => {
    if (!playing) {
      return;
    }

    let last = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const delta = now - last;
      last = now;
      setPlayback((state) => tick(state, delta, context));
      frame = requestAnimationFrame(step);
    });

    return () => cancelAnimationFrame(frame);
  }, [playing, context]);

  // Effect: subscribes to Embla, an external system, so swipes, arrows and keys restart the new slide's timer.
  useEffect(() => {
    if (!api) {
      return;
    }

    const onSelect = (): void => setPlayback((state) => goTo(state, api.selectedScrollSnap()));
    api.on("select", onSelect);

    return () => {
      api.off("select", onSelect);
    };
  }, [api]);

  // Effect: pushes the slide that playback advanced to into Embla, which owns the scroll position.
  useEffect(() => {
    if (api && api.selectedScrollSnap() !== playback.index) {
      api.scrollTo(playback.index);
    }
  }, [api, playback.index]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    // Also after clicking an arrow, which leaves focus on it; controls like Download keep space for themselves
    if (event.key === " " && event.target instanceof Element && spaceTogglesPause(event.target, event.currentTarget)) {
      event.preventDefault();
      setPlayback((state) => togglePause(state, context));
    }
  };

  const holdPlayback = (): void => setPlayback(hold);
  const releasePlayback = (): void => setPlayback(release);

  return (
    <Carousel
      opts={{ loop: false }}
      setApi={setApi}
      className="focus-visible:ring-ring/50 w-full rounded-xl outline-none focus-visible:ring-[3px]"
      aria-label={`Year in Review ${review.year}`}
      tabIndex={0}
      onKeyDown={handleKeyDown}
    >
      <StoryProgress
        progress={slides.map((_, index) => slideProgress(playback, index, context))}
        isPlaying={playing}
        canPlay={playback.index < slides.length - 1}
        onTogglePause={() => setPlayback((state) => togglePause(state, context))}
      />
      <CarouselContent
        className="select-none"
        onPointerDown={holdPlayback}
        onPointerUp={releasePlayback}
        onPointerCancel={releasePlayback}
        onPointerLeave={releasePlayback}
      >
        {slides.map((slide, index) => (
          <CarouselItem key={slide.key} aria-label={`Slide ${index + 1} of ${slides.length}`}>
            {slide.content}
          </CarouselItem>
        ))}
      </CarouselContent>
      <CarouselPrevious className="hidden sm:inline-flex" {...{ [STORY_NAVIGATION_ATTRIBUTE]: true }} />
      <CarouselNext className="hidden sm:inline-flex" {...{ [STORY_NAVIGATION_ATTRIBUTE]: true }} />
    </Carousel>
  );
};

export default Story;
