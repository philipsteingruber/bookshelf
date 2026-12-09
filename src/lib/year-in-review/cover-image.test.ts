import { describe, expect, it } from "vitest";

import { detectCoverImageType, type LookupAddresses, parseCoverUrl, resolvesToAllowedAddresses } from "./cover-image";

describe("parseCoverUrl", () => {
  it("accepts an https cover URL", () => {
    expect(parseCoverUrl("https://books.google.com/books/content?id=abc")?.href).toBe(
      "https://books.google.com/books/content?id=abc",
    );
  });

  it("accepts an http cover URL", () => {
    expect(parseCoverUrl("http://covers.openlibrary.org/b/id/1-L.jpg")?.hostname).toBe("covers.openlibrary.org");
  });

  it("rejects a URL with a scheme other than http or https", () => {
    expect(parseCoverUrl("file:///etc/passwd")).toBeNull();
  });

  it("rejects a data URI", () => {
    expect(parseCoverUrl("data:image/png;base64,iVBORw0KGgo=")).toBeNull();
  });

  it("rejects a relative path", () => {
    expect(parseCoverUrl("/covers/1.jpg")).toBeNull();
  });

  it("rejects localhost", () => {
    expect(parseCoverUrl("http://localhost:3000/cover.jpg")).toBeNull();
  });

  it("rejects a loopback IPv4 address", () => {
    expect(parseCoverUrl("http://127.0.0.1/cover.jpg")).toBeNull();
  });

  it("rejects a private-network IPv4 address", () => {
    expect(parseCoverUrl("http://192.168.1.20/cover.jpg")).toBeNull();
  });

  it("rejects the link-local cloud metadata address", () => {
    expect(parseCoverUrl("http://169.254.169.254/latest/meta-data")).toBeNull();
  });

  it("rejects an IPv6 loopback address", () => {
    expect(parseCoverUrl("http://[::1]/cover.jpg")).toBeNull();
  });

  it("rejects a URL carrying credentials", () => {
    expect(parseCoverUrl("https://user:secret@covers.example/1.jpg")).toBeNull();
  });

  it("rejects a NAT64 address, which can embed a private IPv4 address", () => {
    expect(parseCoverUrl("http://[64:ff9b::10.0.0.1]/cover.jpg")).toBeNull();
  });

  it("rejects an IPv4-mapped IPv6 address of a private network", () => {
    expect(parseCoverUrl("http://[::ffff:192.168.1.20]/cover.jpg")).toBeNull();
  });

  it("accepts a public IPv4 address", () => {
    expect(parseCoverUrl("http://93.184.216.34/cover.jpg")?.hostname).toBe("93.184.216.34");
  });

  it("rejects an IPv4-compatible IPv6 address", () => {
    expect(parseCoverUrl("http://[::127.0.0.1]/cover.jpg")).toBeNull();
  });

  // eslint-disable-next-line vitest/valid-title -- "6to4" is the name of an IPv6 transition mechanism
  it("rejects a 6to4 address, which embeds an IPv4 address", () => {
    expect(parseCoverUrl("http://[2002:7f00:1::]/cover.jpg")).toBeNull();
  });

  it("rejects a Teredo address, which embeds an IPv4 address", () => {
    expect(parseCoverUrl("http://[2001:0:4136:e378:8000:63bf:3fff:fdd2]/cover.jpg")).toBeNull();
  });
});

const bytes = (...values: number[]): Uint8Array => new Uint8Array(values);

describe("detectCoverImageType", () => {
  it("recognises a JPEG from its leading bytes", () => {
    expect(detectCoverImageType(bytes(0xff, 0xd8, 0xff, 0xe0, 0x00))).toBe("image/jpeg");
  });

  it("recognises a PNG from its leading bytes", () => {
    expect(detectCoverImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00))).toBe("image/png");
  });

  it("recognises a GIF from its leading bytes", () => {
    expect(detectCoverImageType(bytes(0x47, 0x49, 0x46, 0x38, 0x39, 0x61))).toBe("image/gif");
  });

  it("rejects a WebP image, which the card renderer can't draw", () => {
    // "RIFF" ... "WEBP"
    expect(detectCoverImageType(bytes(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50))).toBeNull();
  });

  it("rejects an HTML error page served in place of an image", () => {
    expect(detectCoverImageType(new TextEncoder().encode("<!DOCTYPE html>"))).toBeNull();
  });

  it("rejects a body too short to carry a signature", () => {
    expect(detectCoverImageType(bytes(0xff, 0xd8))).toBeNull();
  });
});

const resolvingTo =
  (...addresses: string[]): LookupAddresses =>
  async () =>
    addresses;

describe("resolvesToAllowedAddresses", () => {
  it("allows a hostname that resolves only to public addresses", async () => {
    await expect(
      resolvesToAllowedAddresses("covers.example", resolvingTo("93.184.216.34", "2606:2800:220:1::1")),
    ).resolves.toBe(true);
  });

  it("rejects a hostname that resolves to a private-network address", async () => {
    await expect(resolvesToAllowedAddresses("covers.example", resolvingTo("10.0.0.5"))).resolves.toBe(false);
  });

  it("rejects a hostname when any one of its addresses is blocked", async () => {
    await expect(resolvesToAllowedAddresses("covers.example", resolvingTo("93.184.216.34", "127.0.0.1"))).resolves.toBe(
      false,
    );
  });

  it("rejects a hostname that resolves to a NAT64 address", async () => {
    await expect(resolvesToAllowedAddresses("covers.example", resolvingTo("64:ff9b::a00:1"))).resolves.toBe(false);
  });

  it("rejects a hostname that resolves to no addresses", async () => {
    await expect(resolvesToAllowedAddresses("covers.example", resolvingTo())).resolves.toBe(false);
  });

  it("rejects a hostname whose lookup fails", async () => {
    const failing: LookupAddresses = async () => {
      throw new Error("ENOTFOUND");
    };

    await expect(resolvesToAllowedAddresses("covers.example", failing)).resolves.toBe(false);
  });
});
