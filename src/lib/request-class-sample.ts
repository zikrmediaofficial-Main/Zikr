import { classifyRequest, type RequestClass } from "@/lib/request-class";

/** One request in this many is recorded. A hundred keeps the write volume under a thousand a day. */
export const REQUEST_CLASS_SAMPLE_RATE = 100;

export function shouldSample(randomValue: number, rate = REQUEST_CLASS_SAMPLE_RATE): boolean {
  if (!Number.isFinite(randomValue) || rate <= 0) return false;
  return randomValue < 1 / rate;
}

/**
 * Record a sampled request class.
 *
 * Never throws and never blocks the response for long: this is instrumentation, and a counter that
 * can break a page is worse than no counter. The path is trimmed of its query string, because the
 * query is what distinguishes a prefetch and it is already in the class.
 */
export async function recordRequestClassSample(input: {
  pathname: string;
  search?: string;
  headers: { get(name: string): string | null };
  url?: string;
  key?: string;
  random?: number;
}): Promise<RequestClass | null> {
  if (!shouldSample(input.random ?? Math.random())) return null;
  const requestClass = classifyRequest(input);
  const url = input.url ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const key = input.key ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  if (!url || !key) return requestClass;
  try {
    await fetch(`${url.replace(/\/$/, "")}/rest/v1/request_class_samples`, {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({ request_class: requestClass, path: input.pathname.slice(0, 200) }),
      signal: AbortSignal.timeout(800),
    });
  } catch {
    // A sample that does not arrive is a smaller sample, not a broken request.
  }
  return requestClass;
}
