import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  // Only for Docker. It moves the working folder into .next, where relative upload paths would be lost on the next build.
  output: process.env.BUILD_STANDALONE ? "standalone" : undefined,
  poweredByHeader: false,
  // These packages read files from their own folder at runtime, so they must not be bundled.
  serverExternalPackages: ["pdfkit", "sharp", "pg", "exceljs", "nodemailer"],
  outputFileTracingIncludes: {
    "/**": ["./node_modules/@expo-google-fonts/geist/**/*.ttf", "./node_modules/pdfkit/js/data/**", "./drizzle/**"],
  },
  experimental: { serverActions: { bodySizeLimit: "25mb" } },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  turbopack: {
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
};

export default nextConfig;
