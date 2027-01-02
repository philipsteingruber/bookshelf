import { put } from "@vercel/blob";

/** Uploads a book's cover and returns its URL, or null when that fails: the book is then created without one. */
export async function uploadCoverImage(image: Buffer, contentType: string, label: string): Promise<string | null> {
  try {
    const blob = await put(`covers/${Date.now()}`, image, {
      access: "public",
      contentType,
      // The request has no timeout by default, so a stalled one would block the whole sync.
      abortSignal: AbortSignal.timeout(30_000),
    });
    return blob.url;
  } catch (err) {
    console.error(`  ⚠ Cover upload failed for ${label}:`, err);
    return null;
  }
}
