import { fetchAbsLibraries, fetchAbsLibraryItems, type AbsLibraryItem } from "./abs-client";
import type { AbsBookSync } from "./abs-sync-reader";
import { normalizeProgressPercent } from "./sync-utils";

export interface HyllaSettings {
  url: string;
  user: string;
  password: string;
}

interface HyllaLink {
  item_id: string;
  // Null until the reader has sent a position for the file.
  position: { percentage: number; received_at: string } | null;
}

/** Hylla's settings from the environment, null when none is set. Some but not all of them is an error. */
export function hyllaSettingsFrom(env: Record<string, string | undefined>): HyllaSettings | null {
  const { HYLLA_URL: url, HYLLA_USER: user, HYLLA_PASSWORD: password } = env;
  if (url && user && password) return { url: url.replace(/\/+$/, ""), user, password };
  if (!url && !user && !password) return null;
  const missing = Object.entries({ HYLLA_URL: url, HYLLA_USER: user, HYLLA_PASSWORD: password })
    .filter(([, value]) => !value)
    .map(([name]) => name);
  throw new Error(`Hylla is only partly configured: set ${missing.join(", ")}, or remove the other HYLLA_* settings`);
}

/**
 * The reader's position in each ebook downloaded through Hylla, an ebook server that serves Audiobookshelf's ebooks.
 * Hylla knows a book only by its Audiobookshelf item, so the title, author and ISBN come from Audiobookshelf.
 */
export async function readHyllaSyncData(
  absUrl: string,
  absToken: string,
  hylla: HyllaSettings,
): Promise<AbsBookSync[]> {
  const [links, itemsById] = await Promise.all([fetchLinks(hylla), fetchAllBookItems(absUrl, absToken)]);

  // A replaced ebook has one link per version, each with its own position: the newest is where the reader is.
  const newestPositions = new Map<string, { percentage: number; receivedAt: Date }>();
  for (const { item_id: itemId, position } of links) {
    if (position === null) continue;
    const receivedAt = new Date(position.received_at);
    const known = newestPositions.get(itemId);
    if (!known || receivedAt > known.receivedAt) {
      newestPositions.set(itemId, { percentage: position.percentage, receivedAt });
    }
  }

  const result: AbsBookSync[] = [];
  for (const [itemId, { percentage, receivedAt }] of newestPositions) {
    const item = itemsById.get(itemId);
    if (!item) continue;

    const isFinished = percentage >= 1;
    result.push({
      kind: "ebook",
      absLibraryItemId: itemId,
      title: item.media.metadata.title,
      author: item.media.metadata.authorName ?? "Unknown",
      isbn: item.media.metadata.isbn,
      progressPercent: normalizeProgressPercent(percentage * 100),
      isFinished,
      // Hylla keeps only the latest position, so a book already finished says nothing about when it was started.
      startedAt: isFinished ? null : receivedAt,
      finishedAt: isFinished ? receivedAt : null,
      progressUpdatedAt: receivedAt,
    });
  }
  return result;
}

async function fetchLinks({ url, user, password }: HyllaSettings): Promise<HyllaLink[]> {
  const path = "/api/links";
  const res = await fetch(`${url}${path}`, {
    headers: { Authorization: `Basic ${Buffer.from(`${user}:${password}`).toString("base64")}` },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    throw new Error(`Hylla request to ${path} failed: ${res.status} ${res.statusText}`);
  }
  return ((await res.json()) as { links: HyllaLink[] }).links;
}

// Every book library, because an ebook without an audiobook is usually in a library of its own.
async function fetchAllBookItems(absUrl: string, absToken: string): Promise<Map<string, AbsLibraryItem>> {
  const libraries = (await fetchAbsLibraries(absUrl, absToken)).filter((l) => l.mediaType === "book");
  const items = await Promise.all(libraries.map((l) => fetchAbsLibraryItems(absUrl, absToken, l.id)));
  return new Map(items.flat().map((i) => [i.id, i]));
}
