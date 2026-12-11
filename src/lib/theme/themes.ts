// The one place a Theme is registered. Adding a Theme means three things: its entry here, its
// token values in src/app/themes/<id>.css, and an @import of that file in src/app/globals.css.
// Removing one means deleting all three.
export const THEMES = [
  { id: "classic", name: "Classic" },
  { id: "paper-ink", name: "Paper & ink" },
  { id: "library-green", name: "Library green" },
  { id: "bold-playful", name: "Bold & playful" },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

export const DEFAULT_THEME: ThemeId = "classic";

/** localStorage key holding this device's Theme. */
export const THEME_STORAGE_KEY = "bookshelf-theme";

/** Attribute on the root `html` element that the Theme token sets are selected by. */
export const THEME_ATTRIBUTE = "data-theme";

const isThemeId = (value: string): value is ThemeId => THEMES.some((theme) => theme.id === value);

/** A missing or unrecognised stored value resolves to the default Theme. */
export const resolveTheme = (value: string | null | undefined): ThemeId =>
  value && isThemeId(value) ? value : DEFAULT_THEME;

/**
 * Inlined into the root layout's `<head>` so it runs while the HTML is parsed, before the first
 * paint: it mirrors resolveTheme against the stored value and sets the root attribute, so a reload
 * in a non-default Theme never flashes Classic. If storage is unavailable no attribute is set and
 * the CSS defaults (Classic) apply.
 */
export const THEME_PRE_PAINT_SCRIPT = `(function(){try{var t=localStorage.getItem(${JSON.stringify(
  THEME_STORAGE_KEY,
)});var ids=${JSON.stringify(THEMES.map((theme) => theme.id))};document.documentElement.setAttribute(${JSON.stringify(
  THEME_ATTRIBUTE,
)},ids.indexOf(t)>-1?t:${JSON.stringify(DEFAULT_THEME)})}catch(e){}})()`;
