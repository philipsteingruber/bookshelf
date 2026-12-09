import "server-only";

import { lookup } from "node:dns/promises";

import type { Logger } from "pino";

import {
  detectCoverImageType,
  type LookupAddresses,
  MAX_COVER_BYTES,
  parseCoverUrl,
  resolvesToAllowedAddresses,
} from "./cover-image";

/** The whole download, redirects included, must finish within this. */
const COVER_FETCH_TIMEOUT_MS = 5000;
const MAX_REDIRECTS = 3;

class CoverRejectedError extends Error {}

const lookupAllAddresses: LookupAddresses = async (hostname) =>
  (await lookup(hostname, { all: true })).map(({ address }) => address);

/**
 * Follows redirects by hand so every hop is checked against the same URL rules as the stored cover URL, and
 * resolves each hop's hostname first so a public name pointing at a private address is refused too.
 */
const fetchWithCheckedRedirects = async (
  url: URL,
  signal: AbortSignal,
  lookupAddresses: LookupAddresses,
): Promise<Response> => {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!(await resolvesToAllowedAddresses(current.hostname, lookupAddresses))) {
      throw new CoverRejectedError("host resolves to a disallowed address");
    }
    const response = await fetch(current, { signal, redirect: "manual", headers: { Accept: "image/*" } });
    const location = response.headers.get("location");
    if (response.status < 300 || response.status >= 400 || !location) return response;

    await response.body?.cancel();
    const next = URL.canParse(location, current) ? parseCoverUrl(new URL(location, current).href) : null;
    if (!next) throw new CoverRejectedError("redirect to a disallowed URL");
    current = next;
  }
  throw new CoverRejectedError("too many redirects");
};

/** Reads the body, giving up as soon as it passes the size cap instead of buffering an unbounded download. */
const readCappedBody = async (response: Response): Promise<Uint8Array> => {
  const declaredLength = Number(response.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_COVER_BYTES) throw new CoverRejectedError("declared size over the cap");
  if (!response.body) throw new CoverRejectedError("empty body");

  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_COVER_BYTES) {
      await reader.cancel();
      throw new CoverRejectedError("body over the cap");
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  chunks.forEach((chunk) => {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  });
  return bytes;
};

/**
 * Downloads a cover on the server and inlines it as a data URI, so the Summary Card renderer never fetches an
 * image itself (one failed fetch there would fail the whole card). Returns null, and the card shows a
 * placeholder, when the cover is missing, disallowed, unreachable, slow, too large, or in a format the renderer
 * can't draw (anything but JPEG, PNG or GIF).
 */
export const fetchCoverDataUri = async (
  coverUrl: string | null,
  logger: Logger,
  lookupAddresses: LookupAddresses = lookupAllAddresses,
): Promise<string | null> => {
  if (!coverUrl) return null;

  const url = parseCoverUrl(coverUrl);
  if (!url) {
    logger.warn({ coverUrl }, "Summary Card cover URL is not allowed");
    return null;
  }

  try {
    const response = await fetchWithCheckedRedirects(url, AbortSignal.timeout(COVER_FETCH_TIMEOUT_MS), lookupAddresses);
    if (!response.ok) {
      await response.body?.cancel();
      logger.warn({ coverUrl, status: response.status }, "Summary Card cover fetch failed");
      return null;
    }

    const bytes = await readCappedBody(response);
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
