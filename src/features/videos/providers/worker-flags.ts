/**
 * Read-only mirror of the production video worker flags (.github/workflows/generate-ai-video.yml).
 * The admin page runs on Vercel and cannot see the worker environment, so it shows this mirror.
 * scripts/tests/worker-flags.test.ts fails if the workflow and this file drift apart.
 */
export const WORKER_VIDEO_FLAGS = {
  aiEnabled: true,
  hfLtxFastEnabled: true,
  hfWanEnabled: true,
  clipLibraryEnabled: true,
  freeVideoProviderEnabled: false,
  comfyUiEnabled: false,
  dryRun: false,
  dailyLimit: 24,
  order: ["hf_ltx_fast", "hf_wan", "clip_library", "template"],
} as const;
