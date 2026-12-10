/** Marks a Story control whose space press only moves between slides, so the Story takes space for pausing. */
export const STORY_NAVIGATION_ATTRIBUTE = "data-story-navigation";

/** Controls that give space a meaning of their own: pressing a button, following a link, typing in a field. */
const OWN_SPACE_CONTROLS = ["button", "a[href]", "input", "textarea", "select", "[contenteditable]"].join(", ");

/**
 * Whether a space press with focus on `target` pauses or resumes the Story rather than reaching the focused
 * control. Anywhere inside the Story it does, except on a control with its own use for space (the format toggle,
 * Download, Copy image, links, form fields); the slide navigation arrows hand space to the Story.
 */
export const spaceTogglesPause = (target: Element, story: Element): boolean => {
  const control = target.closest(OWN_SPACE_CONTROLS);
  return control == null || !story.contains(control) || control.hasAttribute(STORY_NAVIGATION_ATTRIBUTE);
};
