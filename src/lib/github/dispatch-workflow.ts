import "server-only";
import { getSecretValue } from "@/lib/secrets/secret-resolver";
import { isGitHubWorkflowDispatchAllowed } from "./workflow-dispatch-policy";

const GITHUB_API = "https://api.github.com";
const DEFAULT_REPOSITORY = "zikrmediaofficial-Main/Zikr";

type WorkflowInputs = Record<string, string>;

/**
 * The token, in the order the project has always tried these names.
 *
 * Each name goes through the vault resolver, which returns a stored value first
 * and the environment second, so a token rotated on the admin screen takes
 * effect without a redeploy while an un-migrated deployment keeps working.
 */
async function githubToken(): Promise<string> {
  for (const name of ["GITHUB_DISPATCH_TOKEN", "GITHUB_PAT", "GH_DISPATCH_TOKEN", "GITHUB_TOKEN"]) {
    const value = await getSecretValue(name);
    if (value) return value.trim();
  }
  return "";
}

export async function dispatchGitHubWorkflow(
  workflowFile: string,
  inputs: WorkflowInputs = {},
  ref = "main",
) {
  if (ref !== "main" && !/^v\d+\.\d+\.\d+$/.test(ref)) {
    throw new Error("GitHub workflow dispatch ref must be main or a release tag.");
  }
  if (!isGitHubWorkflowDispatchAllowed({
    VERCEL: process.env.VERCEL,
    VERCEL_URL: process.env.VERCEL_URL,
    VERCEL_ENV: process.env.VERCEL_ENV,
    VERCEL_GIT_COMMIT_REF: process.env.VERCEL_GIT_COMMIT_REF,
    NODE_ENV: process.env.NODE_ENV,
  })) {
    throw new Error(
      "GitHub workflow dispatch is disabled outside the production deployment of main.",
    );
  }

  const token = await githubToken();
  if (!token) {
    throw new Error("GitHub workflow dispatch token is not configured.");
  }

  const repository =
    process.env.GITHUB_REPOSITORY?.trim() || DEFAULT_REPOSITORY;

  const response = await fetch(
    `${GITHUB_API}/repos/${repository}/actions/workflows/${encodeURIComponent(workflowFile)}/dispatches`,
    {
      method: "POST",
      headers: {
        // GitHub rejects a REST call without a User-Agent: "Request forbidden by administrative
        // rules. Please make sure your request has a User-Agent header." Node's fetch does not
        // always send one, so the dispatch sets it explicitly rather than inheriting whatever the
        // runtime happens to do.
        "User-Agent": "zikr-admin-panel",
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ref, inputs }),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    },
  );

  if (response.status !== 204) {
    const detail = (await response.text().catch(() => "")).slice(0, 500);
    throw new Error(
      `GitHub workflow dispatch failed (${response.status}): ${detail || "unknown error"}`,
    );
  }

  return { workflowFile, repository };
}
