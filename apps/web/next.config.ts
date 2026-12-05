import type { NextConfig } from "next";

// CSP は最初に Report-Only で出し、Preview で違反がないことを確かめてから強制する（bootstrap 3.6）
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      // 返信対象 20,000 文字と追加した資料 250,000 文字で UTF-8 の最大約 0.8 MB。既定の 1 MB に近いので広げる
      // （Vercel の 4.5 MB に収まる。docs/designdoc/reply-attachments.md の「API」）
      bodySizeLimit: "2mb",
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy-Report-Only", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
