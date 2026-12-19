import { resolve } from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Docker builds (BUILD_STANDALONE=1, see Dockerfile.web): .next/standalone gets a small server.js
  // and only the node_modules files the pages use, so the image needs no full install. The tracing
  // root is the workspace root, because core and the hoisted node_modules live above client/.
  // Local builds stay as before (standalone needs symlink rights on Windows).
  ...(process.env.BUILD_STANDALONE === '1' ? { output: 'standalone' as const, outputFileTracingRoot: resolve(process.cwd(), '..') } : {}),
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
