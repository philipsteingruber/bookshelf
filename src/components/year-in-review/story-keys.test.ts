import { describe, expect, it } from "vitest";

import { spaceTogglesPause, STORY_NAVIGATION_ATTRIBUTE } from "./story-keys";

/** A Story root holding the given markup, as the Story renders it into the page. */
const renderStory = (markup = ""): HTMLElement => {
  const story = document.createElement("div");
  story.tabIndex = 0;
  story.innerHTML = markup;
  return story;
};

/** The element inside the Story that the selector names; fails the test when the markup has none. */
const elementIn = (story: HTMLElement, selector: string): Element => {
  const element = story.querySelector(selector);
  if (element == null) throw new Error(`No ${selector} in the Story`);
  return element;
};

describe("spaceTogglesPause", () => {
  it("pauses when the Story itself has focus", () => {
    const story = renderStory();

    expect(spaceTogglesPause(story, story)).toBe(true);
  });

  it("leaves space to a button that does something other than navigate", () => {
    const story = renderStory(`<button type="button">Copy image</button>`);

    expect(spaceTogglesPause(elementIn(story, "button"), story)).toBe(false);
  });

  it("pauses when a slide navigation arrow has focus", () => {
    const story = renderStory(`<button type="button" ${STORY_NAVIGATION_ATTRIBUTE}>Next slide</button>`);

    expect(spaceTogglesPause(elementIn(story, "button"), story)).toBe(true);
  });

  it("leaves space to a link", () => {
    const story = renderStory(`<a href="/card.png" download>Download</a>`);

    expect(spaceTogglesPause(elementIn(story, "a"), story)).toBe(false);
  });

  it("leaves space to a form field", () => {
    const story = renderStory(`<input type="text" />`);

    expect(spaceTogglesPause(elementIn(story, "input"), story)).toBe(false);
  });

  it("leaves space to an option of the format toggle", () => {
    const story = renderStory(`<div role="radiogroup"><button type="button" role="radio">Portrait</button></div>`);

    expect(spaceTogglesPause(elementIn(story, "[role=radio]"), story)).toBe(false);
  });

  it("pauses when focus is on slide content that is not a control", () => {
    const story = renderStory(`<section tabindex="-1"><p>12 books</p></section>`);

    expect(spaceTogglesPause(elementIn(story, "section"), story)).toBe(true);
  });
});
