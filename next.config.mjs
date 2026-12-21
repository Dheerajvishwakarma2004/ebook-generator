import { securityHeaders } from './security-headers.mjs'

/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    unoptimized: true,
  },
  poweredByHeader: false,
  // pg is loaded at runtime only when CUSTOM_DB_DRIVER=postgres; keep it out of the bundle
  serverExternalPackages: ['pg'],
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders({
          dev: process.env.NODE_ENV !== 'production',
          emulator: process.env.NEXT_PUBLIC_USE_EMULATOR === 'true',
        }),
      },
    ]
  },
}

export default nextConfig
