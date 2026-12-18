import { getPublicEnv, getServerEnv } from '@/lib/env';
import { assertSupabaseConnection } from '@/lib/supabase/server';
import { getYoutubeSyncHealth } from '@/features/videos/integrations/youtube';

import { createSupabaseHealthCheck, type ApiHealthCheck } from "@/lib/services/api-health-status";
import { checkGeminiKeyHealth } from "@/lib/services/gemini-key-health";

export type { ApiHealthCheck, ApiHealthStatus } from "@/lib/services/api-health-status";

async function timed(name: string, check: () => Promise<ApiHealthCheck>): Promise<ApiHealthCheck> {
  try {
    return await check();
  } catch (error) {
    return { name, status: 'error', message: error instanceof Error ? error.message : 'Unknown error' };
  }
}

export async function runApiHealthChecks(): Promise<ApiHealthCheck[]> {
  const publicEnv = getPublicEnv();
  const serverEnv = getServerEnv();

  return Promise.all([
    timed('Supabase Auth/REST', async () => {
      const connected = await assertSupabaseConnection();
      return createSupabaseHealthCheck(connected);
    }),
    // One real request a day, cached: a configured-but-revoked key has to read as a
    // failure, because on 2026-12-16 it read as configured for eight hours while every
    // generation was refused.
    timed('Gemini Quran/Voice AI', () => checkGeminiKeyHealth()),
    timed('YouTube channel API', async () => {
      const health = await getYoutubeSyncHealth();
      if (!health.configured) {
        return { name: 'YouTube channel API', status: 'warning', message: 'YouTube is not configured.' };
      }
      if (health.status === 'ok') {
        const suffix = health.lastSuccessAt ? ` Last successful sync: ${health.lastSuccessAt}.` : '';
        return { name: 'YouTube channel API', status: 'ok', message: `Cached YouTube feed is healthy.${suffix}` };
      }
      if (health.status === 'quota_exceeded') {
        return {
          name: 'YouTube channel API',
          status: 'warning',
          message: 'YouTube API quota is temporarily exhausted. Cached channel content remains available; no live quota-consuming check is performed here.',
        };
      }
      if (health.status === 'error') {
        return {
          name: 'YouTube channel API',
          status: 'warning',
          message: health.lastError ?? 'Last YouTube synchronization failed; cached content remains available when present.',
        };
      }
      return {
        name: 'YouTube channel API',
        status: 'warning',
        message: 'YouTube feed has not been synchronized yet. Run the controlled sync job once configuration is ready.',
      };
    }),
    timed('Public site URL', async () => ({
      name: 'Public site URL',
      status: publicEnv.NEXT_PUBLIC_SITE_URL ? 'ok' : 'error',
      message: publicEnv.NEXT_PUBLIC_SITE_URL ? `Configured: ${publicEnv.NEXT_PUBLIC_SITE_URL}` : 'NEXT_PUBLIC_SITE_URL is missing.',
    })),
    timed('Hadith external API', async () => ({
      name: 'Hadith external API',
      status: serverEnv.HADITH_API_BASE_URL ? 'ok' : 'warning',
      message: serverEnv.HADITH_API_BASE_URL
        ? 'The configured Hadith API base URL is available as an external fallback.'
        : 'No external Hadith API base URL is configured; local/imported database content will be used.',
    })),
  ]);
}