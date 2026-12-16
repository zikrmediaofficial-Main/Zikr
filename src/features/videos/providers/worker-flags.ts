/**
 * Read-only mirror of the production video worker flags (.github/workflows/generate-ai-video.yml).
 * The admin page runs on Vercel and cannot see the worker environment, so it shows this mirror.
 * scripts/tests/worker-flags.test.ts fails if the workflow and this file drift apart.
 */
export const WORKER_VIDEO_FLAGS = {
  // The public Space is on as of 2026-12-16, by the owner's decision that every
  // generator either works or is gone: a provider that is wired and permanently
  // switched off is neither. The free ZeroGPU quota is 5 minutes of GPU a day and
  // one Wan call reserves 120s of it, so the budget pre-flight in the adapter is
  // what keeps a day to two clips rather than the switch staying down. This mirror
  // is only a fallback now: the panel reads what the worker reported.
  aiEnabled: true,
  hfWanEnabled: true,
  clipLibraryEnabled: true,
  dryRun: false,
  dailyLimit: 24,
  order: ["hf_wan", "clip_library", "template"],
} as const;
