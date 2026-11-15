import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: { '/*': ['./app/Lebanese_Legal_PDF_Templates/**/*.pdf', './config/fonts/Amiri-Regular.ttf'] },
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // One workspace page. Redirects keep the query string, so ?case=<id> survives.
  redirects() {
    return [
      { source: "/", destination: "/workspace", permanent: false },
      { source: "/cases", destination: "/workspace", permanent: false },
      { source: "/cases/:id", destination: "/workspace?case=:id", permanent: false },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
