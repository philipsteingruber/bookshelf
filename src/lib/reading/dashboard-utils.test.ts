import { describe, expect, it } from "vitest";

import {
  getDashboardMaxReadingBooksCount,
  getDashboardMaxReadNextBooksCount,
  getDashboardRecentlyReadBooksCount,
} from "./dashboard-utils";

describe("getDashboardMaxReadNextBooksCount", () => {
  it("shows more Up next books on xl-wide than on xl", () => {
    expect(getDashboardMaxReadNextBooksCount("xl-wide")).toBe(4);
  });
});

describe("getDashboardRecentlyReadBooksCount", () => {
  it("shows as many Recently finished books on xl-wide as on the widest tier", () => {
    expect(getDashboardRecentlyReadBooksCount("xl-wide")).toBe(getDashboardRecentlyReadBooksCount("2xl"));
  });
});

describe("getDashboardMaxReadingBooksCount", () => {
  it("shows as many Currently reading books on xl-wide as on xl", () => {
    expect(getDashboardMaxReadingBooksCount("xl-wide")).toBe(getDashboardMaxReadingBooksCount("xl"));
  });
});
