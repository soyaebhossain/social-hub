import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // embedded PostgreSQL ships WASM/data files that must not be bundled
  serverExternalPackages: ["@electric-sql/pglite"],
  partialPrefetching: true,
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
