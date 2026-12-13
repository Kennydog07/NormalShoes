import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // @react-pdf/renderer runs in the Node server functions, not the browser bundle.
  serverExternalPackages: ['@react-pdf/renderer'],
  experimental: { serverActions: { bodySizeLimit: '10mb' } },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          // Private business tool: never indexed, never framed.
          { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'same-origin' },
        ],
      },
    ];
  },
};

export default nextConfig;
