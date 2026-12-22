import type { NextConfig } from "next";

const API_URL = process.env.API_URL ?? "http://127.0.0.1:8765";

const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // The browser calls /api/... and Next forwards it to the FastAPI backend (no CORS issues).
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_URL}/api/:path*` }];
  },
};

export default nextConfig;
