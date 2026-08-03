import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

const nextConfig: NextConfig = {
  // Allow LAN / 127.0.0.1 during `next dev` (HMR + /_next assets)
  allowedDevOrigins: ["127.0.0.1", "192.168.0.102", "192.168.0.2"],
};

export default nextConfig;

initOpenNextCloudflareForDev();
