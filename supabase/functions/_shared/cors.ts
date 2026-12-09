// The site is served by the Cloudflare Worker on the dpdns.org host. The old
// vercel.app origin no longer resolves to a project, so allowing it meant every
// browser call from the live site was rejected by origin.
const CANONICAL_ORIGIN = 'https://zikrmediaofficial.dpdns.org';

// Every host the site is actually served from, listed explicitly. No wildcard:
// an origin allow-list that answers '*' is not an allow-list.
const KNOWN_SITE_ORIGINS = [
  CANONICAL_ORIGIN,
  'https://www.zikrmediaofficial.dpdns.org',
  'https://zikr-staging-pages.pages.dev',
];

const allowedOrigins = new Set(
  [...KNOWN_SITE_ORIGINS, ...(Deno.env.get('ALLOWED_ORIGINS') ?? '').split(',')]
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter(Boolean),
);

export function corsHeaders(request: Request): HeadersInit {
  const origin = (request.headers.get('origin') ?? '').trim().replace(/\/$/, '');
  const allowOrigin = origin && allowedOrigins.has(origin) ? origin : CANONICAL_ORIGIN;

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

export function jsonResponse(request: Request, body: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), {
    ...init,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...corsHeaders(request),
      ...(init.headers ?? {}),
    },
  });
}

export function handleOptions(request: Request) {
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}
