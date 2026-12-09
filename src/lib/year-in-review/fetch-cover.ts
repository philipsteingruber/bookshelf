import "server-only";

import type { Logger } from "pino";

import { detectCoverImageType } from "./cover-image";

const COVER_FETCH_TIMEOUT_MS = 5000;
const MAX_COVER_BYTES = 5 * 1024 * 1024;

/**
 * Downloads a cover on the server and inlines it as a data URI, so the Summary Card renderer never fetches a
 * cross-origin image itself (a single failed fetch there would fail the whole card).
 * Returns null, and the card shows a placeholder, when the cover is missing, unreachable, too large or in a
 * format the renderer can't draw.
 */
export const fetchCoverDataUri = async (
  coverUrl: string | null,
  baseUrl: string,
  logger: Logger,
): Promise<string | null> => {
  if (!coverUrl) return null;

  try {
    const url = new URL(coverUrl, baseUrl);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;

    const response = await fetch(url, { signal: AbortSignal.timeout(COVER_FETCH_TIMEOUT_MS) });
    if (!response.ok) {
      logger.warn({ coverUrl, status: response.status }, "Summary Card cover fetch failed");
      return null;
    }

    const declaredLength = Number(response.headers.get("content-length") ?? 0);
    if (declaredLength > MAX_COVER_BYTES) return null;

    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > MAX_COVER_BYTES) return null;

    const type = detectCoverImageType(bytes);
    if (!type) {
      logger.warn({ coverUrl }, "Summary Card cover is in a format the card can't render");
      return null;
    }

    return `data:${type};base64,${Buffer.from(bytes).toString("base64")}`;
  } catch (error) {
    logger.warn({ coverUrl, error }, "Summary Card cover could not be loaded");
    return null;
  }
};
