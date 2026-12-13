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
  // 307, not 308. "Permanent" here means a routing decision we can change in a deploy, and a
  // 308 is a promise the browser keeps longer than we do: these are exactly the URLs that
  // could become real surah pages again. The edge saving does not depend on the status code.
  { source: `/quran/${surah}`, destination: `/mushaf/${page}`, permanent: false },
  { source: `/en/quran/${surah}`, destination: `/en/mushaf/${page}`, permanent: false },
]);

const canonicalClientSiteUrl = PRODUCTION_URL;

/**
 * The content trees a crawler walks. They are public, identical for every
 * anonymous visitor, and expensive to render on the Worker, so they get the
 * long edge TTL (set by the zone cache rule) and a browser cache header that
 * stops revalidating on every navigation. Keep this list in step with the
 * zone rule "cache deep content pages for 6 hours".
 */
const CONTENT_ROUTES = [
  '/mushaf',
  '/quran',
  '/scholars',
  '/companions',
  '/hadith',
  '/lessons',
  '/videos',
  '/topics',
  '/dua',
  '/library',
  '/kids',
  '/sections',
];

const nextConfig: NextConfig = {
  env: {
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
    // Deep content pages are what a crawler walks, and each one costs a Worker
    // invocation on a cache miss. The zone cache rule sets the six-hour edge TTL;
    // this header is the browser half of the same decision: stop revalidating on
    // every navigation, and let the edge serve a stale page while it refreshes.
    // The signed-in exclusion lives in the zone rule, not here: it skips any
    // request carrying an sb- cookie, so a rendered page for a signed-in user can
    // never be served to a stranger.
    // The retired surah routes are 307s the Worker emits, and a 3xx is only cacheable when the
    // response itself says so. s-maxage lets the edge store it for a day; max-age=0 keeps it
    // out of the browser, because a shared cache can be purged and a browser cache cannot.
    {
      source: '/quran/:path*',
      headers: [{ key: 'Cache-Control', value: 'public, s-maxage=86400, max-age=0' }],
    },
    {
      source: '/en/quran/:path*',
      headers: [{ key: 'Cache-Control', value: 'public, s-maxage=86400, max-age=0' }],
    },
    ...CONTENT_ROUTES.map((route) => ({
      source: `${route}/:path*`,
      headers: [
        {
          key: 'Cache-Control',
          value: 'public, s-maxage=21600, max-age=60, stale-while-revalidate=86400',
        },
      ],
    })),
  ],
  rewrites: async () => [
    { source: '/sitemap-content/:id.xml', destination: '/sitemap-content/:id' },
  ],
  redirects: async () => [
    // Surah reader retirement (114 x 2 locales), matched before any page renders.
    ...surahRedirects,
    { source: '/home', destination: '/', permanent: false },
    // One screen had two admin URLs and two sidebar entries; the child path redirects to the page it duplicated.
    { source: '/admin/kids/content', destination: '/admin/kids', permanent: false },
    // Search Console still has the old /sitemap submission; point it to the real index.
    { source: '/sitemap', destination: '/sitemap-index.xml', permanent: true },
    { source: '/bookmarks', destination: '/favorites', permanent: false },
    { source: '/auth/signup', destination: '/auth/register', permanent: false },
    { source: '/prayer', destination: '/prayer-times', permanent: true },
    // Taxonomy merge (see src/lib/navigation/catalog.ts). Every retired route
    // answers here before its page is removed, so no URL dies without a target.
    { source: '/islamic-conquests', destination: '/battles/conquests', permanent: true },
    { source: '/conquests', destination: '/battles/conquests', permanent: true },
    { source: '/conquests/:slug', destination: '/battles/:slug', permanent: true },
    { source: '/plans', destination: '/wird/plan', permanent: true },
    { source: '/memorization', destination: '/wird/memorization', permanent: true },
    { source: '/articles', destination: '/library', permanent: true },
    { source: '/articles/:slug', destination: '/library/:slug', permanent: true },
    { source: '/content/:slug', destination: '/library/knowledge/:slug', permanent: true },
    { source: '/poetry', destination: '/tawasheeh/poetry', permanent: true },
    // Retired English mirrors stay in the English tree.
    { source: '/en/conquests', destination: '/en/battles/conquests', permanent: true },
    { source: '/en/conquests/:slug', destination: '/en/battles/:slug', permanent: true },
    { source: '/en/plans', destination: '/en/wird/plan', permanent: true },
    { source: '/en/memorization', destination: '/en/wird/memorization', permanent: true },
    { source: '/en/articles', destination: '/en/library', permanent: true },
    { source: '/en/articles/:slug', destination: '/en/library/:slug', permanent: true },
    { source: '/en/content/:slug', destination: '/en/library/knowledge/:slug', permanent: true },
    { source: '/en/poetry', destination: '/en/tawasheeh/poetry', permanent: true },
    { source: '/battles/qaynuqa', destination: '/battles/banu-qaynuqa', permanent: false },
    { source: '/battles/nadir', destination: '/battles/banu-nadir', permanent: false },
    { source: '/battles/qurayza', destination: '/battles/banu-qurayza', permanent: false },
    { source: '/battles/mutah', destination: '/battles/mu-tah', permanent: false },
    { source: '/battles/salasel', destination: '/battles/dhat-salasil', permanent: false },
    { source: '/prophets/dhul-kifl', destination: '/prophets/dhulkifl', permanent: true },
    { source: '/prophets/zakariyya', destination: '/prophets/zakariya', permanent: true },
    // The video studio absorbed five admin doors as panels, and the stalled-review
    // page became a filter on the queue. The pages are gone, so their URLs answer
    // here instead of 404ing for a bookmark or a link in an older screen.
    { source: '/admin/video/review', destination: '/admin/video/requests?filter=review', permanent: false },
    { source: '/admin/video/sources', destination: '/admin/video/studio?panel=sources', permanent: false },
    { source: '/admin/video/scripts', destination: '/admin/video/studio?panel=scripts', permanent: false },
    { source: '/admin/video/voices', destination: '/admin/video/studio?panel=voices', permanent: false },
    { source: '/admin/video/visuals', destination: '/admin/video/studio?panel=visuals', permanent: false },
    { source: '/admin/video/assets', destination: '/admin/video/studio?panel=assets', permanent: false },
  ],
  productionBrowserSourceMaps: false,
  trailingSlash: false,
  experimental: {
    serverActions: { bodySizeLimit: '4mb' },
    optimizePackageImports: ['lucide-react'],
  },
};

export default nextConfig;
