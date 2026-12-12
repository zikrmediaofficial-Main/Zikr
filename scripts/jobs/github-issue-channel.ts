/**
 * GitHub issue delivery for production alerts.
 *
 * The publish stall guard opens an issue with the workflow's own token, so an
 * alert reaches a person without any extra secret. The queue-failure alert had
 * only a webhook and an email channel, and both were unset in production: every
 * failure ended as a log line, which is how the 2026-12-11 loss was found by
 * noticing an absence rather than by being told. This module is the channel
 * both alerts can carry a message on.
 */
export type IssueChannelResult = { configured: boolean; sent: boolean; detail: string };

function configured(value: string | undefined) {
  return value?.trim() || null;
}

/** True when a workflow token and repository are in the environment. */
export function githubIssueChannelAvailable(): boolean {
  const token = configured(process.env.GH_TOKEN) ?? configured(process.env.GITHUB_TOKEN);
  const repo = configured(process.env.GITHUB_REPOSITORY);
  return Boolean(token && repo);
}

async function githubFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const token = configured(process.env.GH_TOKEN) ?? configured(process.env.GITHUB_TOKEN);
  const repo = configured(process.env.GITHUB_REPOSITORY);
  if (!token || !repo) throw new Error("no GitHub token or repository in the environment");
  const response = await fetch("https://api.github.com/repos/" + repo + path, {
    ...init,
    headers: {
      Authorization: "Bearer " + token,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(path + " returned HTTP " + response.status);
  return response;
}

/**
 * One issue per title prefix, not one per run: a failure that persists comments
 * on the open issue instead of opening a new one on every worker run. The
 * comment body carries the run timestamp, so a repeated alert is still visible
 * as a repeated alert.
 */
export async function openOrUpdateIssue(input: {
  titlePrefix: string;
  title: string;
  body: string;
}): Promise<IssueChannelResult> {
  if (!githubIssueChannelAvailable()) return { configured: false, sent: false, detail: "issue: not configured" };
  try {
    const listing = await githubFetch("/issues?state=open&per_page=100&sort=created&direction=desc");
    const open = (await listing.json()) as Array<{ number: number; title: string }>;
    const existing = open.find((issue) => issue.title.startsWith(input.titlePrefix));
    if (existing) {
      await githubFetch("/issues/" + existing.number + "/comments", {
        method: "POST",
        body: JSON.stringify({ body: input.body }),
      });
      return { configured: true, sent: true, detail: "issue: commented on #" + existing.number };
    }
    const created = await githubFetch("/issues", {
      method: "POST",
      body: JSON.stringify({ title: input.title, body: input.body }),
    });
    const issue = (await created.json()) as { number?: number };
    return { configured: true, sent: true, detail: "issue: opened #" + (issue.number ?? "?") };
  } catch (error) {
    return {
      configured: true,
      sent: false,
      detail: "issue: failed (" + (error instanceof Error ? error.message : String(error)) + ")",
    };
  }
}
