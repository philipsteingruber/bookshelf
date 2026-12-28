export const STEAM_LEVELS = [1, 2, 3, 4, 5] as const;

export type SteamLevel = (typeof STEAM_LEVELS)[number];

const STEAM_LEVEL_LABELS: Record<SteamLevel, string> = {
  1: "Glimpses and kisses",
  2: "Behind closed doors",
  3: "Open door",
  4: "Explicit open door",
  5: "Explicit and plentiful",
};

/** The Steam Level a stored value stands for, or null when it isn't one. */
export function toSteamLevel(value: string | number | null): SteamLevel | null {
  return STEAM_LEVELS.find((level) => String(level) === String(value)) ?? null;
}

/** A Steam Level's number and label: "4 · Explicit open door". */
export function formatSteamLevel(level: SteamLevel): string {
  return `${level} · ${STEAM_LEVEL_LABELS[level]}`;
}
