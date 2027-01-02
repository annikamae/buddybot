/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The API routes read these files at runtime, so they must ship with them.
  outputFileTracingIncludes: {
    '/api/**/*': ['./knowledge_base/**/*'],
  },
  // Second line of defence: a reply can never make the browser load remote media.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: "img-src 'self' data: blob:; media-src 'none'; object-src 'none'; base-uri 'self'",
          },
        ],
      },
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'github.com',
      },
      {
        protocol: 'https',
        hostname: 'avatars.githubusercontent.com',
      },
    ],
  },
  experimental: {
    serverActions: {
      bodySizeLimit: '8mb',
    },
  },
};

module.exports = nextConfig;
