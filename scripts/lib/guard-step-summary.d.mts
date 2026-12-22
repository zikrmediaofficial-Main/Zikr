/**
 * Appends Markdown to the GitHub Actions step summary for the current job.
 *
 * When GITHUB_STEP_SUMMARY is not set - a local run, or a job without a summary file - the
 * Markdown is printed to stdout instead, trimmed of its trailing blank lines.
 */
export function appendStepSummary(markdown: string): void;
