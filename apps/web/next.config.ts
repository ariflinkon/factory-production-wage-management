import type { NextConfig } from "next";
const dev = process.env.NODE_ENV === "development";
const config: NextConfig = {
  output: "export", reactStrictMode: true, images: { unoptimized: true }, transpilePackages: ["@k/core", "@k/ui"], typescript: { ignoreBuildErrors: true }, distDir: process.env.NEXT_DIST ?? ".next",
  ...(dev ? { output: undefined, rewrites: async () => ["/api/:p*", "/login", "/sso", "/brand/:p*"].map((source) => ({ source, destination: "http://localhost:4000" + source })) } : {}),
};
export default config;
