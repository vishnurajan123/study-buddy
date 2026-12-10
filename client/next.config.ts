import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // proxy.ts forwards /api/* to NestJS, and Next buffers the request body for it. Above this
    // size the body is silently cut off (default 10 MB). Uploads may be 20 MB, plus a little
    // for the multipart wrapping. NestJS still refuses files over 20 MB itself (413).
    proxyClientMaxBodySize: '21mb',
  },
  // `core` is a workspace package shipped as TypeScript source (no build step).
  transpilePackages: ['core'],
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
