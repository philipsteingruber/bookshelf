import { describe, expect, it } from "vitest";

import { buildCompositeKey, normalizeAuthor, normalizeTitle, stripSubtitle, titleParts } from "./normalizer";

describe("normalizeTitle", () => {
  it("lowercases the title", () => {
    expect(normalizeTitle("Blood Pact")).toBe("blood pact");
  });

  it("trims surrounding whitespace", () => {
    expect(normalizeTitle("  blood pact  ")).toBe("blood pact");
  });

  it("strips leading 'The '", () => {
    expect(normalizeTitle("The Name of the Wind")).toBe("name of the wind");
  });

  it("strips leading 'A '", () => {
    expect(normalizeTitle("A Memory Called Empire")).toBe("memory called empire");
  });

  it("strips leading 'An '", () => {
    expect(normalizeTitle("An Absolutely Remarkable Thing")).toBe("absolutely remarkable thing");
  });

  it("strips articles case-insensitively", () => {
    expect(normalizeTitle("THE Lord of the Rings")).toBe("lord of the rings");
    expect(normalizeTitle("the Dark Knight")).toBe("dark knight");
  });

  it("does not strip articles that appear mid-title", () => {
    expect(normalizeTitle("All the Light We Cannot See")).toBe("all the light we cannot see");
  });

  it("does not affect titles starting with a number", () => {
    expect(normalizeTitle("1984")).toBe("1984");
    expect(normalizeTitle("13th Legion")).toBe("13th legion");
  });

  it("does not strip 'the' when it is part of a word at the start", () => {
    expect(normalizeTitle("Theorem")).toBe("theorem");
  });

  it("treats curly and straight apostrophes as equivalent", () => {
    expect(normalizeTitle("The Regent’s Shadow")).toBe(normalizeTitle("The Regent's Shadow"));
  });

  it("treats curly and straight double quotes as equivalent", () => {
    expect(normalizeTitle("The “Great” Escape")).toBe(normalizeTitle('The "Great" Escape'));
  });
});

describe("stripSubtitle", () => {
  it("strips a colon-separated subtitle", () => {
    expect(stripSubtitle("Hoops & Heartstrings: A Rivals-to-Lovers Sapphic Romance")).toBe("Hoops & Heartstrings");
  });

  it("strips an em-dash-separated subtitle", () => {
    expect(stripSubtitle("Dune — The Complete Saga")).toBe("Dune");
  });

  it("returns the title unchanged when there is no subtitle", () => {
    expect(stripSubtitle("Time to Play")).toBe("Time to Play");
  });

  it("does not lowercase or otherwise normalize the remaining title", () => {
    expect(stripSubtitle("The Name of the Wind: Book One")).toBe("The Name of the Wind");
  });
});

describe("titleParts", () => {
  it("splits off the subtitle", () => {
    expect(titleParts("The Saltmarch: A Novel")).toEqual({ parts: ["saltmarch", "novel"], volume: null });
  });

  it.each(["Saltmarch: Volume 2", "Saltmarch: Volume II", "Saltmarch, Book 2", "Saltmarch — Vol. 2"])(
    "takes the volume out of %j",
    (title) => {
      expect(titleParts(title)).toEqual({ parts: ["saltmarch"], volume: 2 });
    },
  );

  it("keeps a title that is only a volume", () => {
    expect(titleParts("Book 2")).toEqual({ parts: ["book 2"], volume: 2 });
  });
});

describe("normalizeAuthor", () => {
  it("lowercases the author", () => {
    expect(normalizeAuthor("Dan Abnett")).toBe("dan abnett");
  });

  it("trims surrounding whitespace", () => {
    expect(normalizeAuthor("  dan abnett  ")).toBe("dan abnett");
  });

  it("preserves punctuation", () => {
    expect(normalizeAuthor("J.R.R. Tolkien")).toBe("j.r.r. tolkien");
  });

  it("treats curly and straight apostrophes as equivalent", () => {
    expect(normalizeAuthor("Chris O’Brien")).toBe(normalizeAuthor("Chris O'Brien"));
  });
});

describe("buildCompositeKey", () => {
  it("builds key without series", () => {
    expect(buildCompositeKey("Blood Pact", "Dan Abnett", null, null)).toBe("blood pact|danabnett");
  });

  it("builds key with series", () => {
    expect(buildCompositeKey("Blood Pact", "Dan Abnett", "Gaunt's Ghosts", 12)).toBe(
      "blood pact|danabnett|gaunt's ghosts|12",
    );
  });

  it("strips leading article from title but not from series name", () => {
    expect(buildCompositeKey("A Thousand Sons", "Graham McNeill", "The Horus Heresy", 12)).toBe(
      "thousand sons|grahammcneill|the horus heresy|12",
    );
  });

  it("falls back to title+author key when series name is null", () => {
    expect(buildCompositeKey("Circe", "Madeline Miller", null, 1)).toBe("circe|madelinemiller");
  });

  it("falls back to title+author key when series index is null", () => {
    expect(buildCompositeKey("Circe", "Madeline Miller", "Some Series", null)).toBe("circe|madelinemiller");
  });

  it("matches an author whose initials are spaced differently", () => {
    expect(buildCompositeKey("Saltmarch", "A. B. Marsh", null, null)).toBe(
      buildCompositeKey("Saltmarch", "AB  Marsh", null, null),
    );
  });

  it("matches the same authors credited in another order", () => {
    expect(buildCompositeKey("Saltmarch", "Ada Marsh & Bea Quill", null, null)).toBe(
      buildCompositeKey("Saltmarch", "Bea Quill, Ada Marsh", null, null),
    );
  });

  it("tells authors apart whose names use a non-Latin script", () => {
    expect(buildCompositeKey("Saltmarch", "Анна Петрова", null, null)).not.toBe(
      buildCompositeKey("Saltmarch", "Иван Сидоров", null, null),
    );
  });

  it("matches titles that differ only by curly vs. straight apostrophe", () => {
    expect(buildCompositeKey("The Regent’s Shadow", "Chris Wraight", null, null)).toBe(
      buildCompositeKey("The Regent's Shadow", "Chris Wraight", null, null),
    );
  });
});
