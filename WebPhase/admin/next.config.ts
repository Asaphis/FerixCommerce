import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  // The API is reached through this app, not through a second public host.
  // Server rendering talks to loopback; the browser talks to this same origin.
  // That removes a whole class of "the console could not reach the server"
  // failures caused by a separate tunnel expiring on its own.
  async rewrites() {
    return [
      { source: "/ferix-api/:path*", destination: "http://127.0.0.1:8010/:path*" },
    ];
  },
};

export default nextConfig;
