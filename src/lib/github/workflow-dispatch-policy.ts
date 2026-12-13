import { deploymentEnvironment, detectRuntime, type RuntimeMarker } from "../deployment-environment";

export type WorkflowDispatchEnvironment = {
  VERCEL?: string;
  VERCEL_URL?: string;
  VERCEL_ENV?: string;
  VERCEL_GIT_COMMIT_REF?: string;
  NODE_ENV?: string;
};

/**
 * Vercel Preview and Development deployments share production-backed
 * integrations. They must never dispatch a GitHub workflow that executes
 * with production repository secrets. Local development remains available
 * for explicit developer testing outside a Vercel deployment.
 */
export function isGitHubWorkflowDispatchAllowed(
  env: WorkflowDispatchEnvironment,
  runtime: RuntimeMarker = detectRuntime(env),
): boolean {
  const isVercelRuntime = env.VERCEL === "1" || Boolean(env.VERCEL_URL?.trim());
  if (isVercelRuntime) {
    return env.VERCEL_ENV === "production" && env.VERCEL_GIT_COMMIT_REF === "main";
  }

  // Off Vercel this used to return true unconditionally, which meant the rule above had never
  // once been applied to the deployment that actually serves the site. The app runs on Cloudflare
  // Workers now, where VERCEL_ENV is never set: read the environment from NODE_ENV and the
  // runtime marker instead.
  const environment = deploymentEnvironment(env, runtime);
  if (environment === "production") {
    // The Worker is production, and main is the only ref that deploys it, so the "only from main"
    // half is met by construction rather than by a variable that is never set. A production
    // deployment that names a different ref is still refused.
    return env.VERCEL_GIT_COMMIT_REF === undefined || env.VERCEL_GIT_COMMIT_REF === "main";
  }
  if (environment === "preview") return false;
  // Local development keeps working: the token there is the developer's own, and refusing it
  // would break the dispatch the admin panel needs without protecting anything.
  return runtime === "node";
}
