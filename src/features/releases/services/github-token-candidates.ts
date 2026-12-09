/** Ordered, de-duplicated GitHub tokens the release manager may try. */
export function githubTokenCandidates(env: Record<string, string | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const key of ["GITHUB_TOKEN", "GH_TOKEN", "GITHUB_DISPATCH_TOKEN"]) {
    const value = env[key]?.trim();
    if (value && !seen.has(value)) {
      seen.add(value);
      out.push(value);
    }
  }
  return out;
}

/** Calls GitHub with each token in turn; only a 401 (rejected credentials) moves to the next one. */
export async function fetchWithTokenFallback(
  tokens: readonly string[],
  send: (token: string) => Promise<Response>,
): Promise<Response> {
  let last: Response | null = null;
  for (const token of tokens) {
    const response = await send(token);
    if (response.status !== 401) return response;
    last = response;
  }
  if (last) return last;
  throw new Error("no GitHub token configured");
}
