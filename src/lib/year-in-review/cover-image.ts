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
