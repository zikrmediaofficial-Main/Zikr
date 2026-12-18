import { getServerEnv } from '@/lib/env';
import { supabaseServerAdminRequest } from '@/lib/supabase/admin-rest';
import type { ApiHealthCheck } from '@/lib/services/api-health-status';

/**
 * Is the Gemini key a working key, or just a string that is present?
 *
 * The check this replaces asked `Boolean(process.env.GEMINI_API_KEY)` and answered
 * "A Gemini API key is configured" - which was true and useless. On 2026-12-16 Google
 * revoked the key with 403 "Your API key was reported as leaked", the content generator
 * quarantined 458 items, and the dashboard went on saying the key was configured for
 * eight hours. A health check that cannot tell a revoked key from a working one is a
 * check on the presence of a string, not on the thing the string is for.
 *
 * One real request to the models endpoint settles it. It is cached for a day in
 * admin_settings, so a dashboard reload cannot burn quota, and a failure to read or
 * write the cache falls back to the probe rather than to silence.
 */

const PROBE_KEY = 'gemini_key_probe';
const CACHE_MS = 24 * 60 * 60 * 1000;
const PROBE_TIMEOUT_MS = 8_000;
const MODELS_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

type ProbeRecord = {
  checkedAt: string;
  status: 'ok' | 'refused';
  httpStatus: number;
  /** Google's own sentence, kept verbatim so the dashboard can quote it. */
  message: string;
};

export function describeGeminiProbe(record: ProbeRecord): ApiHealthCheck {
  if (record.status === 'ok') {
    return {
      name: 'Gemini Quran/Voice AI',
      status: 'ok',
      message: `The Gemini key answered the models endpoint (HTTP ${record.httpStatus}) on ${record.checkedAt}.`,
    };
  }
  return {
    name: 'Gemini Quran/Voice AI',
    status: 'error',
    message: `The Gemini key is configured but refused (HTTP ${record.httpStatus}): ${record.message} Checked ${record.checkedAt}.`,
  };
}

function firstKey(): string | null {
  const serverEnv = getServerEnv();
  const direct = serverEnv.GEMINI_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim();
  if (direct) return direct;
  for (let index = 1; index <= 30; index += 1) {
    const candidate = process.env[`GEMINI_API_KEY_${index}`]?.trim();
    if (candidate) return candidate;
  }
  return null;
}

async function readCachedProbe(): Promise<ProbeRecord | null> {
  try {
    const rows = await supabaseServerAdminRequest<Array<{ value: ProbeRecord | null }>>(
      `/rest/v1/admin_settings?key=eq.${PROBE_KEY}&select=value&limit=1`,
      { timeoutMs: 3_000, retries: 0 },
    );
    const value = rows?.[0]?.value;
    if (!value || typeof value !== 'object') return null;
    const checkedAt = Date.parse(String(value.checkedAt ?? ''));
    if (!Number.isFinite(checkedAt) || Date.now() - checkedAt > CACHE_MS) return null;
    if (value.status !== 'ok' && value.status !== 'refused') return null;
    return value;
  } catch {
    return null;
  }
}

async function writeCachedProbe(record: ProbeRecord): Promise<void> {
  try {
    await supabaseServerAdminRequest(`/rest/v1/admin_settings?on_conflict=key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify([
        { key: PROBE_KEY, value: record, description: 'Daily Gemini key probe: does the configured key still answer?' },
      ]),
      timeoutMs: 3_000,
      retries: 0,
    });
  } catch {
    // A cache that cannot be written must not turn a working key into a red.
  }
}

async function probe(key: string): Promise<ProbeRecord> {
  const checkedAt = new Date().toISOString();
  try {
    const response = await fetch(`${MODELS_URL}?key=${encodeURIComponent(key)}`, {
      method: 'GET',
      cache: 'no-store',
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    if (response.ok) return { checkedAt, status: 'ok', httpStatus: response.status, message: '' };
    const body = await response.text().catch(() => '');
    let message = body.slice(0, 200);
    try {
      const parsed = JSON.parse(body) as { error?: { message?: string } };
      if (parsed?.error?.message) message = parsed.error.message;
    } catch {
      // Keep the raw slice; a non-JSON refusal is still a refusal.
    }
    return { checkedAt, status: 'refused', httpStatus: response.status, message };
  } catch (error) {
    // A network failure is not a verdict on the key, and must not be cached as one.
    throw error instanceof Error ? error : new Error('Gemini key probe failed');
  }
}

export async function checkGeminiKeyHealth(): Promise<ApiHealthCheck> {
  const key = firstKey();
  if (!key) {
    return {
      name: 'Gemini Quran/Voice AI',
      status: 'warning',
      message: 'No Gemini API key is configured; AI features may use static fallback responses.',
    };
  }
  const cached = await readCachedProbe();
  if (cached) return describeGeminiProbe(cached);
  const record = await probe(key);
  await writeCachedProbe(record);
  return describeGeminiProbe(record);
}
