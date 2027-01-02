import { fetchAbsExpandedItems, fetchAllAbsBookItems, type AbsExpandedItem } from "./abs-client";
import { extractYear, stripHtml } from "./calibre-sync-reader";
import type { SourceDetails } from "./sync-details";

export interface AbsCatalogBook extends SourceDetails {
  absItemId: string;
  hasAudiobook: boolean;
  // Whether it has an ebook whose pages can be counted.
  hasEbook: boolean;
  addedAt: number;
}

/** Every book in Audiobookshelf, whether or not it has been started. */
export async function readAbsCatalog(baseUrl: string, token: string): Promise<AbsCatalogBook[]> {
  const listed = await fetchAllAbsBookItems(baseUrl, token);
  const items = await fetchAbsExpandedItems(
    baseUrl,
    token,
    listed.map((i) => i.id),
  );
  return items.map(toCatalogBook);
}

function toCatalogBook({ id, addedAt, media }: AbsExpandedItem): AbsCatalogBook {
  const { metadata } = media;
  const authors = metadata.authors.map(({ name }) => ({ name: name.replace(/\s+/g, " ").trim() }));
  // A Bookshelf book has one series.
  const series = metadata.series[0];
  return {
    absItemId: id,
    title: metadata.title.trim(),
    author: authors.map((a) => a.name).join(" & ") || "Unknown",
    authors,
    // Trimmed like Bookshelf stores it. Otherwise it would differ in every run.
    seriesName: series?.name.trim() || null,
    seriesIndex: toSeriesIndex(series?.sequence),
    isbn: metadata.isbn || null,
    publishedYear: extractYear(metadata.publishedYear),
    summary: stripHtml(metadata.description ?? "") || null,
    tags: metadata.genres,
    hasAudiobook: media.numAudioFiles > 0,
    hasEbook: media.ebookFormat === "epub",
    addedAt,
  };
}

function toSeriesIndex(sequence: string | null | undefined): number | null {
  const index = sequence ? Number(sequence) : NaN;
  return Number.isNaN(index) ? null : index;
}
