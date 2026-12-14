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
    const isProd = process.env.NODE_ENV === "production";
    const csp = [
      "default-src 'self'",
      // Next.js inlines small bootstrap scripts; no third-party scripts are loaded.
      `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "font-src 'self'",
      "connect-src 'self'",
      "frame-src https://www.youtube-nocookie.com https://player.vimeo.com",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "object-src 'none'",
      // Server actions redirect to Paystack checkout and Google sign-in.
      `form-action 'self' https://checkout.paystack.com https://accounts.google.com${isProd ? "" : " http://localhost:*"}`,
    ].join("; ");
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          ...(isProd ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }] : []),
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
