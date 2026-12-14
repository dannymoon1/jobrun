import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Almost every page depends on who is signed in and what they've paid for,
  // so we use classic request-time rendering rather than Cache Components.
  cacheComponents: false,
  poweredByHeader: false,
  experimental: {
    authInterrupts: true, // forbidden() / unauthorized()
    // Uploads are capped at 10 MB in code; leave headroom for form fields.
    // Both limits matter: the proxy silently truncates bodies over its limit.
    serverActions: { bodySizeLimit: "12mb" },
    proxyClientMaxBodySize: "12mb",
  },
  serverExternalPackages: ["pg"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
