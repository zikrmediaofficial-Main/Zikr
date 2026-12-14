/**
 * Which environment this process is running as.
 *
 * VERCEL_ENV was the only signal the app had, and the app no longer runs on
 * Vercel: it runs on Cloudflare Workers, where VERCEL_ENV is never set. Every
 * branch that asked "is this production?" therefore answered no in production.
 *
 * NODE_ENV is reliable there. Next's runtime shim sets process.env.NODE_ENV to
 * "production" at Worker startup (verified in the deployed bundle, not inferred),
 * so it is the signal to fall back on. The Workers marker is the tie-breaker that
 * keeps a local `next start` from being treated as production, and it is read
 * from two independent globals so a missing one cannot make production look like
 * development: a fix that turned a permissive bug into a denied dispatch would be
 * the same mistake in the other direction.
 */

export type DeploymentEnvironment = "production" | "preview" | "development";

export type RuntimeMarker = "cloudflare-workers" | "vercel" | "node";

type EnvLike = Record<string, string | undefined>;

/** True inside the Cloudflare Workers runtime, using globals rather than a header. */
export function isCloudflareWorkersRuntime(): boolean {
  const globalScope = globalThis as unknown as { WebSocketPair?: unknown };
  if (typeof globalScope.WebSocketPair !== "undefined") return true;
  try {
    return typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";
  } catch {
    return false;
  }
}

export function detectRuntime(env: EnvLike = process.env): RuntimeMarker {
  if (isCloudflareWorkersRuntime()) return "cloudflare-workers";
  if ((env.VERCEL_ENV ?? "").trim()) return "vercel";
  return "node";
}

/**
 * The environment this process is serving. An explicit VERCEL_ENV wins when it is
 * present, so nothing that still sets it changes behaviour.
 */
export function deploymentEnvironment(
  env: EnvLike = process.env,
  runtime: RuntimeMarker = detectRuntime(env),
): DeploymentEnvironment {
  const vercelEnv = (env.VERCEL_ENV ?? "").trim().toLowerCase();
  if (vercelEnv === "production" || vercelEnv === "preview" || vercelEnv === "development") {
    return vercelEnv;
  }
  const nodeEnv = (env.NODE_ENV ?? "").trim().toLowerCase();
  if (nodeEnv === "production") {
    // The deployed Worker is production; a local `next start` is not.
    return runtime === "cloudflare-workers" ? "production" : "development";
  }
  return "development";
}

export function isProductionDeployment(
  env: EnvLike = process.env,
  runtime: RuntimeMarker = detectRuntime(env),
): boolean {
  return deploymentEnvironment(env, runtime) === "production";
}
