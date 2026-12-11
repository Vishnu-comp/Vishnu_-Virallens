/** @type {import('next').NextConfig} */
const apiOrigin = process.env.API_ORIGIN || "http://127.0.0.1:4000";

const nextConfig = {
  reactStrictMode: true,
  // The browser only ever talks to this app's origin; /api is proxied to the
  // Express server so the session cookie stays first-party.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiOrigin}/api/:path*` }];
  },
};

export default nextConfig;
