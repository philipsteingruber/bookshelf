import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import SteamLevelBadge from "./steam-level-badge";

describe("SteamLevelBadge", () => {
  it("shows the level's number with its label", () => {
    render(<SteamLevelBadge level={4} />);
    expect(screen.getByText("Steam 4 · Explicit open door")).toBeInTheDocument();
  });

  it("renders nothing for a book without a level", () => {
    const { container } = render(<SteamLevelBadge level={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});
