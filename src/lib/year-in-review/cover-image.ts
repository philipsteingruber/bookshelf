/** The image formats the Summary Card renderer (Satori, behind `next/og`) can draw from raw bytes. */
export type CoverImageType = "image/jpeg" | "image/png" | "image/gif";

const SIGNATURES: { type: CoverImageType; signature: number[] }[] = [
  { type: "image/jpeg", signature: [0xff, 0xd8, 0xff] },
  { type: "image/png", signature: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { type: "image/gif", signature: [0x47, 0x49, 0x46, 0x38] },
];

/**
 * Identifies a cover image from its leading bytes rather than its Content-Type header, which hosts don't
 * always set right. Null means the card can't draw it (e.g. WebP or AVIF), so it shows a placeholder instead.
 */
export const detectCoverImageType = (bytes: Uint8Array): CoverImageType | null =>
  SIGNATURES.find(({ signature }) => signature.every((byte, index) => bytes[index] === byte))?.type ?? null;

/** The largest cover the server will inline into the Summary Card. */
export const MAX_COVER_BYTES = 5 * 1024 * 1024;

export const isWithinCoverSizeLimit = (byteLength: number): boolean => byteLength <= MAX_COVER_BYTES;

/**
 * Resolves a stored cover URL (absolute, or a path relative to the app) to the URL the server may fetch.
 * Null means the cover must not be fetched: only http and https are allowed.
 */
export const resolveCoverUrl = (coverUrl: string, baseUrl: string): URL | null => {
  if (!URL.canParse(coverUrl, baseUrl)) return null;
  const url = new URL(coverUrl, baseUrl);
  return url.protocol === "https:" || url.protocol === "http:" ? url : null;
};
