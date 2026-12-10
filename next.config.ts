import type { NextConfig } from 'next';
import { PRODUCTION_URL } from './src/lib/site';
import { SURAH_START_PAGE } from './src/lib/content/surah-pages';

/**
 * The retired surah reader redirects to the Mushaf page that starts the surah.
 * These live in the router manifest rather than in the page component so a
 * redirect costs a route match instead of a full server render: when the page
 * did the redirect, every /quran/{surah} hit paid an SSR pass on the Worker and
 * the heavier ones intermittently failed with 1102 (resource limits).
 */
const surahRedirects = Object.entries(SURAH_START_PAGE).flatMap(([surah, page]) => [
  { source: `/quran/${surah}`, destination: `/mushaf/${page}`, permanent: true },
  { source: `/en/quran/${surah}`, destination: `/en/mushaf/${page}`, permanent: true },
]);

const canonicalClientSiteUrl = PRODUCTION_URL;

const nextConfig: NextConfig = {
  env: {
    // Baked at build time, so every deploy carries a stamp a visitor can see in
    // the footer and the cache proof can compare against the previous deploy.
    NEXT_PUBLIC_BUILD_STAMP: (process.env.GITHUB_SHA || '').slice(0, 7) || 'local',
    NEXT_PUBLIC_SUPABASE_URL:
      process.env.NEXT_PUBLIC_SUPABASE_URL || '',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
    NEXT_PUBLIC_SITE_URL: canonicalClientSiteUrl,
  },
  reactStrictMode: true,
  poweredByHeader: false,
  outputFileTracingExcludes: {
    '/*': ['./.env.local', './.env.*.local'],
  },
  compress: true,
  images: {
    unoptimized: false,
    remotePatterns: [
      { protocol: 'https', hostname: 'supabase.co' },
      { protocol: 'https', hostname: '*.supabase.co' },
      { protocol: 'https', hostname: 'i.ytimg.com' },
      { protocol: 'https', hostname: 'img.youtube.com' },
      { protocol: 'https', hostname: 'yt3.ggpht.com' },
      { protocol: 'https', hostname: '*.fbcdn.net' },
      { protocol: 'https', hostname: '*.fbsbx.com' },
      { protocol: 'https', hostname: 'res.cloudinary.com' },
    ],
    formats: ['image/avif', 'image/webp'],
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048, 3840],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
  },
  headers: async () => [
    {
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'geolocation=(self), microphone=(self), camera=()' },
        { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
      ],
    },
    {
      source: '/api/:path*',
      headers: [{ key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' }],
    },
    {
      source: '/static/:path*',
      headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
    },
    {
      source: '/:path*.svg',
      headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
    },
  ],
  rewrites: async () => [
    { source: '/sitemap-content/:id.xml', destination: '/sitemap-content/:id' },
  ],
  redirects: async () => [
    // Surah reader retirement (114 x 2 locales), matched before any page renders.
    ...surahRedirects,
    { source: '/home', destination: '/', permanent: false },
    // Search Console still has the old /sitemap submission; point it to the real index.
    { source: '/sitemap', destination: '/sitemap-index.xml', permanent: true },
    { source: '/bookmarks', destination: '/favorites', permanent: false },
    { source: '/auth/signup', destination: '/auth/register', permanent: false },
    { source: '/prayer', destination: '/prayer-times', permanent: true },
    { source: '/islamic-conquests', destination: '/conquests', permanent: true },
    { source: '/battles/qaynuqa', destination: '/battles/banu-qaynuqa', permanent: false },
    { source: '/battles/nadir', destination: '/battles/banu-nadir', permanent: false },
    { source: '/battles/qurayza', destination: '/battles/banu-qurayza', permanent: false },
    { source: '/battles/mutah', destination: '/battles/mu-tah', permanent: false },
    { source: '/battles/salasel', destination: '/battles/dhat-salasil', permanent: false },
    { source: '/prophets/dhul-kifl', destination: '/prophets/dhulkifl', permanent: true },
    { source: '/prophets/zakariyya', destination: '/prophets/zakariya', permanent: true },
  ],
  productionBrowserSourceMaps: false,
  trailingSlash: false,
  experimental: {
    serverActions: { bodySizeLimit: '4mb' },
    optimizePackageImports: ['lucide-react'],
  },
};

export default nextConfig;
