export const DEFAULT_ABS_URL = process.env.ABS_URL ?? "http://localhost:13378";

export interface AbsMediaProgress {
  id: string;
  libraryItemId: string;
  episodeId: string | null;
  duration: number;
  progress: number; // 0-1 fraction
  currentTime: number;
  isFinished: boolean;
  lastUpdate: number;
  startedAt: number | null;
  finishedAt: number | null;
}

export interface AbsLibrary {
  id: string;
  name: string;
  mediaType: "book" | "podcast";
}

export interface AbsLibraryItem {
  id: string;
  media: {
    metadata: {
      title: string;
      authorName: string | null;
      isbn: string | null;
      asin: string | null;
    };
  };
}

/** The fields of an expanded item that its list entry lacks or flattens. */
export interface AbsExpandedItem {
  id: string;
  addedAt: number;
  media: {
    metadata: {
      title: string;
      authors: { name: string }[];
      series: { name: string; sequence: string | null }[];
      genres: string[];
      publishedYear: string | null;
      description: string | null;
      isbn: string | null;
    };
    numAudioFiles: number;
    ebookFormat?: string;
  };
}

interface AbsMeResponse {
  mediaProgress: AbsMediaProgress[];
}

interface AbsLibrariesResponse {
  libraries: AbsLibrary[];
}

interface AbsLibraryItemsResponse {
  results: AbsLibraryItem[];
}

async function absRequest(baseUrl: string, token: string, path: string, postBody?: object): Promise<Response> {
  // Timeout added 2026-08-24 alongside sync-calibre.ts's uploadCover() fix
  // (docs/kb/bookshelf.md) — same unbounded-fetch pattern, shared by
  // sync-abs.ts and find-fuzzy-duplicates.ts.
  const res = await fetch(`${baseUrl}${path}`, {
    headers: { Authorization: `Bearer ${token}`, ...(postBody && { "Content-Type": "application/json" }) },
    ...(postBody && { method: "POST", body: JSON.stringify(postBody) }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    throw new Error(`ABS request to ${path} failed: ${res.status} ${res.statusText}`);
  }
  return res;
}

async function absFetch<T>(baseUrl: string, token: string, path: string, postBody?: object): Promise<T> {
  return (await (await absRequest(baseUrl, token, path, postBody)).json()) as T;
}

/** An item's cover image or ebook, with its content type. */
export async function fetchAbsFile(
  baseUrl: string,
  token: string,
  itemId: string,
  file: "cover" | "ebook",
): Promise<{ data: Buffer; contentType: string | null }> {
  // Without "raw", Audiobookshelf converts the cover to a smaller image.
  const res = await absRequest(baseUrl, token, `/api/items/${itemId}/${file}${file === "cover" ? "?raw=1" : ""}`);
  return { data: Buffer.from(await res.arrayBuffer()), contentType: res.headers.get("content-type") };
}

export async function fetchAbsMediaProgress(baseUrl: string, token: string): Promise<AbsMediaProgress[]> {
  const me = await absFetch<AbsMeResponse>(baseUrl, token, "/api/me");
  return me.mediaProgress;
}

export async function fetchAbsLibraries(baseUrl: string, token: string): Promise<AbsLibrary[]> {
  const res = await absFetch<AbsLibrariesResponse>(baseUrl, token, "/api/libraries");
  return res.libraries;
}

export async function fetchAbsLibraryItems(
  baseUrl: string,
  token: string,
  libraryId: string,
): Promise<AbsLibraryItem[]> {
  const res = await absFetch<AbsLibraryItemsResponse>(
    baseUrl,
    token,
    `/api/libraries/${libraryId}/items?minified=1&limit=0`,
  );
  return res.results;
}

/** The items of every book library, because an ebook without an audiobook is usually in a library of its own. */
export async function fetchAllAbsBookItems(baseUrl: string, token: string): Promise<AbsLibraryItem[]> {
  const libraries = (await fetchAbsLibraries(baseUrl, token)).filter((l) => l.mediaType === "book");
  return (await Promise.all(libraries.map((l) => fetchAbsLibraryItems(baseUrl, token, l.id)))).flat();
}

export async function fetchAbsExpandedItems(
  baseUrl: string,
  token: string,
  itemIds: string[],
): Promise<AbsExpandedItem[]> {
  // Audiobookshelf answers an empty list with an error.
  if (itemIds.length === 0) return [];
  const res = await absFetch<{ libraryItems: AbsExpandedItem[] }>(baseUrl, token, "/api/items/batch/get", {
    libraryItemIds: itemIds,
  });
  return res.libraryItems;
}

export async function resolveBookLibraryId(baseUrl: string, token: string): Promise<string> {
  const libraries = await fetchAbsLibraries(baseUrl, token);
  const bookLibraries = libraries.filter((l) => l.mediaType === "book");
  if (bookLibraries.length === 0) {
    throw new Error("No ABS library with mediaType 'book' found.");
  }
  if (bookLibraries.length > 1) {
    const names = bookLibraries.map((l) => `${l.name} (${l.id})`).join(", ");
    throw new Error(`Multiple ABS book libraries found — pass --library-id explicitly. Candidates: ${names}`);
  }
  return bookLibraries[0].id;
}
