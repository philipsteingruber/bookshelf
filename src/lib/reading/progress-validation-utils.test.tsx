import { describe, expect, it } from "vitest";

import { validateProgress } from "@/lib/reading";

describe("validateProgress", () => {
  describe("percentage mode", () => {
    it("accepts progress above the current value up to 100%", () => {
      const result = validateProgress({
        value: "50",
        progressType: "%",
        currentProgress: 25,
        pageCount: 300,
      });

      expect(result).toBeNull();
    });

    it("rejects progress <= current book progress", () => {
      const currentProgress = 25;
      const result = validateProgress({
        value: "25",
        progressType: "%",
        currentProgress,
        pageCount: 300,
      });

      expect(result).toEqual(`Progress must be greater than ${currentProgress}`);
    });

    it("rejects progress above 100%", () => {
      const result = validateProgress({
        value: "125",
        progressType: "%",
        currentProgress: 25,
        pageCount: 300,
      });

      expect(result).toEqual(`Progress must be between 0 and 100`);
    });

    it("rejects negative progress", () => {
      const result = validateProgress({
        value: "-1",
        progressType: "%",
        currentProgress: 25,
        pageCount: 300,
      });

      expect(result).toEqual(`Progress must be between 0 and 100`);
    });

    it("rejects non-numeric input", () => {
      const result = validateProgress({
        value: "test",
        progressType: "%",
        currentProgress: 25,
        pageCount: 300,
      });

      expect(result).toEqual("Enter a valid number");
    });
  });

  describe("pages mode", () => {
    it("accepts pages above the current page up to pageCount", () => {
      const result = validateProgress({
        value: "160",
        progressType: "pages",
        currentProgress: 50,
        pageCount: 300,
      });

      expect(result).toBeNull();
    });

    it("rejects pages > pageCount", () => {
      const pageCount = 300;
      const result = validateProgress({
        value: "310",
        progressType: "pages",
        currentProgress: 50,
        pageCount,
      });

      expect(result).toEqual(`Progress cannot be greater than ${pageCount}`);
    });

    it("rejects a negative page number", () => {
      const result = validateProgress({
        value: "-1",
        progressType: "pages",
        currentProgress: 50,
        pageCount: 300,
      });

      expect(result).toEqual("Progress must be a positive number");
    });

    it("rejects pages that result in same/lower percentage than current", () => {
      const currentProgress = 50;
      const pageCount = 300;
      const pagesRead = Math.floor((50 / 100) * pageCount);
      const result = validateProgress({
        value: "140",
        progressType: "pages",
        currentProgress,
        pageCount,
      });

      expect(result).toEqual(`Progress must be greater than ${pagesRead} pages`);
    });

    it("rejects non-numeric input", () => {
      const result = validateProgress({
        value: "test",
        progressType: "pages",
        currentProgress: 50,
        pageCount: 300,
      });

      expect(result).toEqual("Enter a valid number");
    });

    it("converts a page value to its percentage equivalent", () => {
      const result = validateProgress({
        value: "78",
        progressType: "pages",
        currentProgress: 25,
        pageCount: 300,
      });

      expect(result).toBeNull();
    });
  });
});
