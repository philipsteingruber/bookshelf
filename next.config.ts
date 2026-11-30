import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactCompiler: true,
  transpilePackages: ["react-markdown"],
  images: {
    remotePatterns: [
      new URL("https://3k01dt1q3i.ufs.sh/**/*"),
      new URL("https://9ostrido5oryl0p5.public.blob.vercel-storage.com/**/*"),
      {
        protocol: "https",
        hostname: "books.google.com",
      },
    ],
  },
  devIndicators: false,
  // Anti-framing and basic hardening only. A full script/style CSP would need Clerk's sources allowlisted.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
