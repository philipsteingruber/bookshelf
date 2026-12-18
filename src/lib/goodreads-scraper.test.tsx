import { beforeEach, describe, expect, it, vi } from "vitest";

import { scrape } from "./goodreads-scraper";

describe("goodreadsScraper", () => {
  describe("scrape", () => {
    beforeEach(() => vi.clearAllMocks());

    it("rejects non-URL strings", async () => {
      await expect(scrape("NON URL STRING")).rejects.toMatchObject({
        message: "Invalid URL",
      });
    });

    it("rejects URLs not from goodreads.com domain", async () => {
      await expect(scrape("http://google.com")).rejects.toMatchObject({
        message: "Invalid URL",
      });
    });
  });
});
