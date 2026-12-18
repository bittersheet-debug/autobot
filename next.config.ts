import path from "path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    root: path.resolve(process.cwd()),
  },
  serverExternalPackages: [
    "@electric-sql/pglite",
    "pg",
    "telegraf",
    "ws",
    "qrcode",
    "jsqr",
    "pngjs",
    "jpeg-js",
  ],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
