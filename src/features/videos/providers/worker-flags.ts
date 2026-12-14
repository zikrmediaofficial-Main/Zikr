/**
 * Read-only mirror of the production video worker flags (.github/workflows/generate-ai-video.yml).
 * The admin page runs on Vercel and cannot see the worker environment, so it shows this mirror.
 * scripts/tests/worker-flags.test.ts fails if the workflow and this file drift apart.
 */
export const WORKER_VIDEO_FLAGS = {
  // The two public Hugging Face Spaces are off because they never produced:
  // 2 requests on 3 December and nothing in the ten days since, across roughly
  // forty scheduled runs. The free ZeroGPU quota is 5 minutes of GPU a day and
  // one LTX call reserves 120s of it, so even a working token buys two clips a
  // day. A provider that reserves quota and returns nothing is the waste the
  // owner ruled out; the clip library and the FFmpeg renderer carry production.
  aiEnabled: false,
  hfLtxFastEnabled: false,
  hfWanEnabled: false,
  clipLibraryEnabled: true,
  freeVideoProviderEnabled: false,
  comfyUiEnabled: false,
  dryRun: false,
  dailyLimit: 24,
  order: ["hf_ltx_fast", "hf_wan", "clip_library", "template"],
} as const;
