import type { NextConfig } from "next";
const dev = process.env.NODE_ENV === "development";
const config: NextConfig = {
  output: "export", reactStrictMode: true, images: { unoptimized: true }, transpilePackages: ["@k/core", "@k/ui"], typescript: { ignoreBuildErrors: true }, distDir: process.env.NEXT_DIST ?? ".next",
  // ডেমো অন্য সাইটের একটি ফোল্ডারে বসে (apps/demo)
  ...(process.env.NEXT_PUBLIC_DEMO === "1" ? { basePath: process.env.NEXT_PUBLIC_ROOT, trailingSlash: true } : {}),
  ...(dev ? { output: undefined, rewrites: async () => ["/api/:p*", "/login", "/sso", "/brand/:p*", "/mark/:p*", "/app.webmanifest"].map((source) => ({ source, destination: "http://localhost:4000" + source })) } : {}),
};
export default config;
