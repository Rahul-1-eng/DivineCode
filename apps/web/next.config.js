/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  env: {NEXT_PUBLIC_WEB_REVISION: (process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0,8)},
  transpilePackages: ['react-syntax-highlighter', 'refractor'],
  images: {
    remotePatterns: [ // Updated from 'domains' to 'remotePatterns' for Next.js 14+
      { protocol: 'https', hostname: 'lh3.googleusercontent.com' },
      { protocol: 'https', hostname: 'avatars.githubusercontent.com' },
      { protocol: 'https', hostname: 'res.cloudinary.com' },
    ],
  },
};

const withPWA = require('next-pwa')({
  dest: 'public',
  publicExcludes: ['!noprecache/**/*', '!vendor/monaco/**/*', '!studio/**/*'],
  disable: process.env.NODE_ENV === 'development',
  // Do not cache account, standings, or login responses, including a separate API origin.
  runtimeCaching: [
    { urlPattern: ({url}) => url.pathname.startsWith('/api/'), handler: 'NetworkOnly', method: 'GET' },
    ...require('next-pwa/cache'),
  ],
  register: false,
  skipWaiting: true,
});

module.exports = withPWA(nextConfig);