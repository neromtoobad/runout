import type { NextConfig } from "next";

const config: NextConfig = {
  images: { remotePatterns: [{ protocol: "https", hostname: "cdn-images.dzcdn.net" }] },
};

export default config;
