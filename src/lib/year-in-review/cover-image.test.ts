import { describe, expect, it } from "vitest";

import { detectCoverImageType } from "./cover-image";

const bytes = (...values: number[]): Uint8Array => new Uint8Array([...values, 0, 0, 0, 0, 0, 0, 0, 0]);

describe("detectCoverImageType", () => {
  it("recognises a JPEG by its signature", () => {
    expect(detectCoverImageType(bytes(0xff, 0xd8, 0xff))).toBe("image/jpeg");
  });

  it("recognises a PNG by its signature", () => {
    expect(detectCoverImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image/png");
  });

  it("recognises a GIF by its signature", () => {
    expect(detectCoverImageType(bytes(0x47, 0x49, 0x46, 0x38))).toBe("image/gif");
  });

  it("rejects a WebP, which the card renderer cannot draw", () => {
    // "RIFF" + size + "WEBP"
    expect(detectCoverImageType(bytes(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50))).toBeNull();
  });

  it("rejects bytes too short to hold a signature", () => {
    expect(detectCoverImageType(new Uint8Array([0xff]))).toBeNull();
  });
});
