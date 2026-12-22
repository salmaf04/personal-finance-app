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
  // El navegador llama a /api/... y Next lo reenvía al backend FastAPI (sin problemas de CORS).
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_URL}/api/:path*` }];
  },
};

export default nextConfig;
