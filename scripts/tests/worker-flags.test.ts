import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WORKER_VIDEO_FLAGS as f } from "../../src/features/videos/providers/worker-flags";

const wf = readFileSync(".github/workflows/generate-ai-video.yml", "utf8");
const val = (key: string) => wf.match(new RegExp("^\\s+" + key + ': "?([^"\\n]+)"?\\s*$', "m"))?.[1]?.trim();
assert.equal(val("VIDEO_AI_ENABLED"), String(f.aiEnabled));
assert.equal(val("HF_LTX_FAST_VIDEO_ENABLED"), String(f.hfLtxFastEnabled));
assert.equal(val("HF_WAN_VIDEO_ENABLED"), String(f.hfWanEnabled));
assert.equal(val("CLIP_LIBRARY_ENABLED"), String(f.clipLibraryEnabled));
assert.equal(val("FREE_VIDEO_PROVIDER_ENABLED"), String(f.freeVideoProviderEnabled));
assert.equal(val("COMFYUI_ENABLED"), String(f.comfyUiEnabled));
assert.equal(val("VIDEO_AUTOMATION_DRY_RUN"), String(f.dryRun));
assert.equal(val("VIDEO_DAILY_LIMIT"), String(f.dailyLimit));
assert.equal(val("VIDEO_PROVIDER_ORDER"), f.order.join(","));
console.log("worker-flags tests passed");
