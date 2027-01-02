const LEADING_ARTICLES = /^(the|a|an)\s+/i;
const SUBTITLE_SEPARATOR = /\s*[:—]\s*/;
const CURLY_QUOTES = /[‘’]/g;
const CURLY_DOUBLE_QUOTES = /[“”]/g;

// Different metadata sources (e.g. Audible vs. Calibre/OpenLibrary) disagree
// on straight vs. curly quotes for the same title/author, which would
// otherwise silently break exact-match composite-key lookups.
function normalizeQuotes(value: string): string {
  return value.replace(CURLY_QUOTES, "'").replace(CURLY_DOUBLE_QUOTES, '"');
}

export function normalizeTitle(title: string): string {
  return normalizeQuotes(title.toLowerCase().trim()).replace(LEADING_ARTICLES, "");
}

// Strips a ": Subtitle" or " — Subtitle" suffix. Different metadata sources
// (e.g. Audible vs. a hand-entered ebook title) often disagree on whether to
// include the subtitle at all, so matching on the main title alone is a
// useful fallback when the two full titles don't match exactly.
export function stripSubtitle(title: string): string {
  return title.split(SUBTITLE_SEPARATOR)[0]!.trim();
}

const VOLUME = /\b(?:volume|vol\.?|book|part)\s+(\d+|[ivx]+)$/i;
const ROMAN_NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

/**
 * A title's main title and subtitles, normalized, with the volume taken out of them: "Title: Volume 2" and
 * "Title, Book II" both have the part "title" and the volume 2. The volume is null if there is none.
 */
export function titleParts(title: string): { parts: string[]; volume: number | null } {
  const parts: string[] = [];
  let volume: number | null = null;
  for (const part of title.trim().split(SUBTITLE_SEPARATOR)) {
    const match = VOLUME.exec(part);
    const number = match ? volumeNumber(match[1]!) : null;
    volume ??= number;
    const rest = number === null ? part : part.slice(0, match!.index).replace(/[\s,]+$/, "");
    if (rest) parts.push(normalizeTitle(rest));
  }
  return { parts: parts.length > 0 ? parts : [normalizeTitle(title)], volume };
}

function volumeNumber(written: string): number | null {
  return /\d/.test(written) ? Number(written) : ROMAN_NUMERALS.indexOf(written.toUpperCase()) + 1 || null;
}

export function normalizeAuthor(author: string): string {
  return normalizeQuotes(author.toLowerCase().trim());
}

// Sources space initials differently ("A. B. Marsh", "A.B. Marsh"), and credit
// the authors of one book in different orders, joined by "&" or a comma.
function authorKey(author: string): string {
  return author
    .split(/[&,]/)
    .map((name) =>
      name
        .normalize("NFC")
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]/gu, ""),
    )
    .filter(Boolean)
    .sort()
    .join("&");
}

export function buildCompositeKey(
  title: string,
  author: string,
  seriesName: string | null,
  seriesIndex: number | null,
): string {
  const base = `${normalizeTitle(title)}|${authorKey(author)}`;
  if (seriesName !== null && seriesIndex !== null) {
    return `${base}|${seriesName.toLowerCase().trim()}|${seriesIndex}`;
  }
  return base;
}
