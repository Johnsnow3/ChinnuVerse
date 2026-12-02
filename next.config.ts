import type { NextConfig } from "next";
import { LIVE_TV_CSP_CONNECT_SOURCES } from "./src/lib/live-tv/security";

const CSP_DIRECTIVES = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' https: data: blob:",
  "font-src 'self' https://fonts.gstatic.com data:",
  "media-src 'self' https: blob: data:",
  `connect-src 'self' https://*.supabase.co wss://*.supabase.co https://proxy.fastdevelopers.in https://*.hakunaymatata.com https://*.aoneroom.com ${LIVE_TV_CSP_CONNECT_SOURCES.join(" ")}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=31536000; includeSubDomains",
  },
  {
    key: "Content-Security-Policy",
    value: CSP_DIRECTIVES,
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "pbcdnw.aoneroom.com",
      },
      {
        protocol: "https",
        hostname: "macdn.aoneroom.com",
      },
      {
        protocol: "https",
        hostname: "h5.aoneroom.com",
      },
      {
        protocol: "https",
        hostname: "**.aoneroom.com",
      },
    ],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: SECURITY_HEADERS,
      },
    ];
  },
};

export default nextConfig;
