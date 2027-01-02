import { put } from "@vercel/blob";

/** Uploads a book's cover and returns its URL, or null when that fails: the book is then created without one. */
export async function uploadCoverImage(image: Buffer, contentType: string, label: string): Promise<string | null> {
  try {
    const blob = await put(`covers/${Date.now()}`, image, {
      access: "public",
      contentType,
      // Root cause of the 2026-08-24 hang (docs/kb/bookshelf.md): this
      // request has no client-side timeout by default, so a stalled network
      // call blocks the entire sync indefinitely instead of failing the way
      // the surrounding try/catch already expects.
      abortSignal: AbortSignal.timeout(30_000),
    });
    return blob.url;
  } catch (err) {
    console.error(`  ⚠ Cover upload failed for ${label}:`, err);
    return null;
  }
}
