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
      // Demo photographs ship inside the storefront's public folder, not the API.
      // Serving them through this app means the console never has to know the
      // storefront's address — which used to be baked in at build time, so every
      // change of preview host silently broke every product picture here.
      { source: "/media/demo/:path*", destination: "http://127.0.0.1:3000/media/demo/:path*" },
    ];
  },
};

export default nextConfig;
