import { appendFileSync } from "node:fs";
import { appendFile } from "node:fs/promises";

export function safePublicSummaryText(value: unknown, maximumLength = 500): string {
  let text = String(value ?? "unknown").replace(/[\r\n\t\u0000-\u001f\u007f]+/g, " ");
  for (const secret of [
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    process.env.SUPABASE_SERVICE_KEY,
    process.env.SUPABASE_ANON_KEY,
  ]) {
    if (secret) text = text.split(secret).join("[redacted]");
  }
  text = text
    .replace(/\bBearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/([?&](?:apikey|token|key)=)[^&\s]+/gi, "$1[redacted]")
    .replace(/\\/g, "\\\\")
    .replace(/\|/g, "\\|")
    .replace(/`/g, "\\`")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return text.slice(0, maximumLength);
}

export async function appendGithubStepSummary(markdown: string): Promise<void> {
  const path = process.env.GITHUB_STEP_SUMMARY;
  if (!path) return;
  await appendFile(path, markdown.trim() + "\n", { encoding: "utf8" });
}

export function reportGithubOutput(name: string, value: string): void {
  const path = process.env.GITHUB_OUTPUT;
  if (!path) return;
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) || /[\r\n]/.test(value)) {
    throw new Error("Invalid GitHub Actions output name or value.");
  }
  // The output value is restricted to a single, internally generated boolean.
  appendFileSync(path, `${name}=${value}\n`, { encoding: "utf8" });
}
