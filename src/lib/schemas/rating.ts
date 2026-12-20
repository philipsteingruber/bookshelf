import z from "zod";

/** Lowest and highest rating, in stars. */
export const RATING_MIN = 0.5;
export const RATING_MAX = 5;
/** Ratings move in half stars: the finest step Calibre stores. */
export const RATING_STEP = 0.5;

export const ratingSchema = z.number().min(RATING_MIN).max(RATING_MAX).multipleOf(RATING_STEP);
