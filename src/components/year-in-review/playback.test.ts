import { describe, expect, it } from "vitest";

import {
  DEFAULT_SLIDE_DURATION_MS,
  goTo,
  hold,
  initialPlayback,
  release,
  slideProgress,
  type PlaybackContext,
  slideDuration,
  tick,
  togglePause,
} from "./playback";

const playing: PlaybackContext = { durations: [1000, 2000, 1000], prefersReducedMotion: false };

describe("tick", () => {
  it("adds the elapsed time to the current slide while playing", () => {
    expect(tick(initialPlayback, 300, playing)).toMatchObject({ index: 0, elapsed: 300 });
  });

  it("moves to the next slide with a fresh timer once the current slide's duration has passed", () => {
    expect(tick({ ...initialPlayback, elapsed: 900 }, 200, playing)).toMatchObject({ index: 1, elapsed: 0 });
  });

  it("stays on the last slide, so playback stops on the Summary Card", () => {
    const onSummaryCard = { ...initialPlayback, index: 2 };

    expect(tick(onSummaryCard, 5000, playing)).toEqual(onSummaryCard);
  });

  it("starts paused when the reader prefers reduced motion", () => {
    const reducedMotion = { ...playing, prefersReducedMotion: true };

    expect(tick(initialPlayback, 300, reducedMotion)).toEqual(initialPlayback);
  });
});

describe("togglePause", () => {
  it("freezes the timer while paused", () => {
    const paused = togglePause({ ...initialPlayback, elapsed: 300 }, playing);

    expect(tick(paused, 300, playing)).toMatchObject({ elapsed: 300 });
  });

  it("resumes the timer where it was paused", () => {
    const resumed = togglePause(togglePause({ ...initialPlayback, elapsed: 300 }, playing), playing);

    expect(tick(resumed, 100, playing)).toMatchObject({ elapsed: 400 });
  });

  it("starts playback for a reader who prefers reduced motion", () => {
    const reducedMotion = { ...playing, prefersReducedMotion: true };

    expect(tick(togglePause(initialPlayback, reducedMotion), 300, reducedMotion)).toMatchObject({ elapsed: 300 });
  });
});

describe("hold and release", () => {
  it("freezes the timer while the reader holds", () => {
    expect(tick(hold(initialPlayback), 300, playing)).toMatchObject({ elapsed: 0 });
  });

  it("resumes the timer when the reader releases", () => {
    expect(tick(release(hold(initialPlayback)), 300, playing)).toMatchObject({ elapsed: 300 });
  });

  it("stays paused on release when the reader had paused before holding", () => {
    const pausedThenHeld = hold(togglePause(initialPlayback, playing));

    expect(tick(release(pausedThenHeld), 300, playing)).toMatchObject({ elapsed: 0 });
  });
});

describe("goTo", () => {
  it("restarts the timer on the slide the reader moves to", () => {
    expect(goTo({ ...initialPlayback, elapsed: 700 }, 2)).toMatchObject({ index: 2, elapsed: 0 });
  });

  it("keeps the timer when the carousel reports the slide already showing", () => {
    const midSlide = { ...initialPlayback, index: 1, elapsed: 700 };

    expect(goTo(midSlide, 1)).toEqual(midSlide);
  });

  it("keeps the reader's pause choice across navigation", () => {
    const paused = togglePause(initialPlayback, playing);

    expect(tick(goTo(paused, 1), 300, playing)).toMatchObject({ elapsed: 0 });
  });
});

describe("slideProgress", () => {
  const midSecondSlide = { ...initialPlayback, index: 1, elapsed: 500 };

  it("shows slides before the current one as full", () => {
    expect(slideProgress(midSecondSlide, 0, playing)).toBe(1);
  });

  it("shows slides after the current one as empty", () => {
    expect(slideProgress(midSecondSlide, 2, playing)).toBe(0);
  });

  it("fills the current slide by the share of its duration that has passed", () => {
    expect(slideProgress(midSecondSlide, 1, playing)).toBe(0.25);
  });

  it("shows the Summary Card as full once it is reached", () => {
    expect(slideProgress({ ...initialPlayback, index: 2 }, 2, playing)).toBe(1);
  });
});

describe("slideDuration", () => {
  it("uses the default display duration for a slide that sets none", () => {
    expect(slideDuration({})).toBe(DEFAULT_SLIDE_DURATION_MS);
  });

  it("uses a slide's own display duration when it sets one", () => {
    expect(slideDuration({ duration: 1234 })).toBe(1234);
  });
});
