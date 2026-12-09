import { BlockList, isIP } from "node:net";

/**
 * Addresses a cover must not be fetched from: loopback, private networks, link-local (including the cloud
 * metadata endpoint) and unspecified, plus every IPv6 form that embeds an IPv4 address (mapped, compatible,
 * NAT64, 6to4, Teredo), since that address could be any of the former.
 */
const blockedAddresses = new BlockList();
blockedAddresses.addSubnet("0.0.0.0", 8, "ipv4");
blockedAddresses.addSubnet("10.0.0.0", 8, "ipv4");
blockedAddresses.addSubnet("100.64.0.0", 10, "ipv4");
blockedAddresses.addSubnet("127.0.0.0", 8, "ipv4");
blockedAddresses.addSubnet("169.254.0.0", 16, "ipv4");
blockedAddresses.addSubnet("172.16.0.0", 12, "ipv4");
blockedAddresses.addSubnet("192.168.0.0", 16, "ipv4");
// IPv4-compatible (::a.b.c.d), which also covers :: (unspecified) and ::1 (loopback).
blockedAddresses.addSubnet("::", 96, "ipv6");
// No rule for IPv4-mapped (::ffff:a.b.c.d): BlockList already checks those against the IPv4 rules above, and a
// ::ffff:0:0/96 rule would match every IPv4 address, public ones included.
blockedAddresses.addSubnet("64:ff9b::", 96, "ipv6");
blockedAddresses.addSubnet("64:ff9b:1::", 48, "ipv6");
blockedAddresses.addSubnet("2001::", 32, "ipv6");
blockedAddresses.addSubnet("2002::", 16, "ipv6");
blockedAddresses.addSubnet("fc00::", 7, "ipv6");
blockedAddresses.addSubnet("fe80::", 10, "ipv6");

const isBlockedHost = (hostname: string): boolean => {
  const host = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return true;

  const family = isIP(host);
  if (family === 0) return false;
  return blockedAddresses.check(host, family === 4 ? "ipv4" : "ipv6");
};

/** Resolves a hostname to every address it points at (`dns.promises.lookup(host, { all: true })` in production). */
export type LookupAddresses = (hostname: string) => Promise<string[]>;

const isBlockedAddress = (address: string): boolean => {
  const family = isIP(address);
  return family === 0 || blockedAddresses.check(address, family === 4 ? "ipv4" : "ipv6");
};

/**
 * Whether a hostname that passed `parseCoverUrl` is safe to fetch from once resolved: every address it resolves
 * to must be allowed, so a public name pointing at a private address is caught. A failed or empty lookup is
 * treated as not allowed.
 */
export const resolvesToAllowedAddresses = async (hostname: string, lookup: LookupAddresses): Promise<boolean> => {
  try {
    const addresses = await lookup(hostname.replace(/^\[|\]$/g, ""));
    return addresses.length > 0 && !addresses.some(isBlockedAddress);
  } catch {
    return false;
  }
};

/** The image formats the Summary Card renderer (Satori, behind `next/og`) can draw from raw bytes. */
export type CoverImageType = "image/jpeg" | "image/png" | "image/gif";

const SIGNATURES: { type: CoverImageType; signature: number[] }[] = [
  { type: "image/jpeg", signature: [0xff, 0xd8, 0xff] },
  { type: "image/png", signature: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { type: "image/gif", signature: [0x47, 0x49, 0x46, 0x38] },
];

/**
 * Identifies a cover from its leading bytes rather than its Content-Type header, which hosts don't always set
 * right. Null means the card can't draw it (e.g. WebP, AVIF, or an HTML error page), so it shows a placeholder.
 */
export const detectCoverImageType = (bytes: Uint8Array): CoverImageType | null =>
  SIGNATURES.find(({ signature }) => signature.every((byte, index) => bytes[index] === byte))?.type ?? null;

/** The largest cover the server downloads and inlines into the Summary Card. */
export const MAX_COVER_BYTES = 5 * 1024 * 1024;

/**
 * Parses a stored cover URL into one the server may fetch for the Summary Card, or null when it must not be
 * fetched: only absolute http(s) URLs without credentials, and never to a local or private-network address.
 */
export const parseCoverUrl = (coverUrl: string): URL | null => {
  if (!URL.canParse(coverUrl)) return null;
  const url = new URL(coverUrl);
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password) return null;
  return isBlockedHost(url.hostname) ? null : url;
};
