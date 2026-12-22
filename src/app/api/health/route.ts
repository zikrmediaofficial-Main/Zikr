import { NextResponse } from 'next/server';
import { hadithFallbackHealth } from '@/features/hadith/services/hadith-fallback-health';
import { BUILD_COMMIT } from '@/lib/build-commit.generated';

export const dynamic = 'force-dynamic';

/**
 * The runtime is Cloudflare Workers, so VERCEL_ENV is absent there and the old
 * fallback answered "production" from NODE_ENV: a real value with a meaning the
 * reader would take the wrong way. Report the runtime we can detect, and let the
 * environment say what it actually knows.
 */
function detectRuntime(): 'cloudflare-workers' | 'vercel' | 'node' {
  const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (userAgent === 'Cloudflare-Workers') return 'cloudflare-workers';
  if (process.env.VERCEL_ENV) return 'vercel';
  return 'node';
}

export async function GET() {
  const runtime = detectRuntime();
  // From the build, not from the environment: see scripts/write-build-commit.mjs for the two times
  // an environment lookup reported a commit the running code did not match.
  const commit = BUILD_COMMIT || null;

  return NextResponse.json(
    {
      ok: true,
      service: 'zikr',
      runtime,
      // "unknown" is honest; "local" and "production" were both guesses.
      commit: commit ?? 'unknown',
      environment:
        process.env.VERCEL_ENV ??
        (runtime === 'cloudflare-workers' ? 'cloudflare-workers' : (process.env.NODE_ENV ?? 'unknown')),
      // A snapshot fallback is a database fault absorbed by a copy. It is reported here so a
      // failing read is visible instead of being hidden behind a plausible page.
      // Module state: these are one isolate's numbers and read 0 on an isolate that has just
      // started, so the scope is in the body. The Worker answers this path itself (worker.ts) and
      // carries the same field; this route is what `next dev` serves, where the Worker is not in
      // the path.
      hadithFallback: { ...hadithFallbackHealth(), scope: "this isolate only" },
      generatedAt: new Date().toISOString(),
    },
    {
      headers: {
        'Cache-Control': 'no-store, max-age=0',
      },
    },
  );
}
