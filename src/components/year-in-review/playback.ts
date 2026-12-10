/** How long a single-number slide stays up while the Story plays. */
export const DEFAULT_SLIDE_DURATION_MS = 5000;

/** How long a slide that lists books or names stays up, so the reader can finish reading it. */
export const LIST_SLIDE_DURATION_MS = 8000;

export const slideDuration = (slide: { duration?: number }): number => slide.duration ?? DEFAULT_SLIDE_DURATION_MS;

export interface PlaybackState {
  index: number;
  elapsed: number;
  /** The reader's own pause choice; undefined until they make one, so the reduced-motion default applies. */
  paused?: boolean;
  held?: boolean;
}

export interface PlaybackContext {
  durations: number[];
  prefersReducedMotion: boolean;
}

export const initialPlayback: PlaybackState = { index: 0, elapsed: 0 };

const isPaused = (state: PlaybackState, { prefersReducedMotion }: PlaybackContext): boolean =>
  state.paused ?? prefersReducedMotion;

export const togglePause = (state: PlaybackState, context: PlaybackContext): PlaybackState => ({
  ...state,
  paused: !isPaused(state, context),
});

/**
 * Moves to a slide with a fresh timer. Moving to the slide already showing changes nothing, because the
 * carousel also reports the slides that playback itself scrolled to.
 */
export const goTo = (state: PlaybackState, index: number): PlaybackState =>
  index === state.index ? state : { ...state, index, elapsed: 0 };

/** How far a slide's progress bar is filled, from 0 to 1. The last slide (the Summary Card) has no timer. */
export const slideProgress = (state: PlaybackState, slideIndex: number, { durations }: PlaybackContext): number => {
  if (slideIndex !== state.index) {
    return slideIndex < state.index ? 1 : 0;
  }

  if (slideIndex === durations.length - 1) {
    return 1;
  }

  return Math.min(state.elapsed / durations[slideIndex], 1);
};

/** Press-and-hold: pauses for as long as the reader holds, on top of any pause choice. */
export const hold = (state: PlaybackState): PlaybackState => ({ ...state, held: true });

export const release = (state: PlaybackState): PlaybackState => ({ ...state, held: false });

export const isPlaying = (state: PlaybackState, context: PlaybackContext): boolean =>
  !isPaused(state, context) && !state.held && state.index < context.durations.length - 1;

export const tick = (state: PlaybackState, deltaMs: number, context: PlaybackContext): PlaybackState => {
  const { durations } = context;

  if (!isPlaying(state, context)) {
    return state;
  }

  const elapsed = state.elapsed + deltaMs;

  if (elapsed >= durations[state.index]) {
    return { ...state, index: state.index + 1, elapsed: 0 };
  }

  return { ...state, elapsed };
};
