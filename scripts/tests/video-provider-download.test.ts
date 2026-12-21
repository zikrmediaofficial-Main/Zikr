import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import {
  MAX_PROVIDER_VIDEO_BYTES,
  readBoundedMediaResponse,
} from "../../src/features/videos/providers/media-response";

// The free_api provider was removed on 2026-12-16: it needed an endpoint this deployment
// never had and had produced nothing. Its URL allowlist went with it, so the checks below
// cover what remains - the shared bounded download boundary.
assert.equal(MAX_PROVIDER_VIDEO_BYTES, 50 * 1024 * 1024);

const exactResponse = new Response(new Uint8Array([1, 2, 3, 4]), {
  headers: { "content-length": "4" },
});
assert.deepEqual(
  await readBoundedMediaResponse(exactResponse, 4),
  new Uint8Array([1, 2, 3, 4]),
  "the exact byte limit must be accepted",
);

const declaredOversize = new Response(new Uint8Array([1, 2, 3]), {
  headers: { "content-length": "3" },
});
await assert.rejects(
  readBoundedMediaResponse(declaredOversize, 2),
  /exceeds the configured byte limit/,
  "declared oversized media must be rejected before buffering",
);

let streamCancelled = false;
const streamingOversize = new Response(new ReadableStream<Uint8Array>({
  start(controller) {
    controller.enqueue(new Uint8Array([1, 2]));
    controller.enqueue(new Uint8Array([3, 4]));
  },
  cancel() {
    streamCancelled = true;
  },
}));
await assert.rejects(
  readBoundedMediaResponse(streamingOversize, 3),
  /exceeds the configured byte limit/,
  "unknown-length media must be bounded while streaming",
);
assert.equal(streamCancelled, true, "oversized streams must be cancelled immediately");

const invalidLength = new Response(new Uint8Array([1]), {
  headers: { "content-length": "not-a-number" },
});
await assert.rejects(
  readBoundedMediaResponse(invalidLength, 10),
  /invalid Content-Length/,
);

await assert.rejects(
  readBoundedMediaResponse(new Response(new Uint8Array([1])), 0),
  /positive safe integer/,
);

const worker = stripComments(readFileSync("scripts/jobs/template-video-automation.ts", "utf8"));
const videoFactoryVerifier = stripComments(readFileSync("scripts/verify-video-factory.mjs", "utf8"));
assert.match(videoFactoryVerifier, /if \(!template\.includes\("readBoundedMediaResponse"\)/);
const hfWorker = readFileSync("scripts/jobs/hf-space-video.py", "utf8");
assert.match(worker, /readBoundedMediaResponse/);
assert.match(worker, /redirect: "error"/);
assert.match(hfWorker, /MAX_VIDEO_BYTES = 50 \* 1024 \* 1024/);
assert.match(hfWorker, /def build_wan_predict_arguments/);
assert.match(hfWorker, /def build_wan_extended_predict_arguments/);
assert.match(hfWorker, /build_wan_predict_arguments\(handle_file, args\.image, prompt, args\.duration, args\.seed\)/);
assert.match(hfWorker, /build_wan_extended_predict_arguments\(handle_file, args\.image, prompt, args\.duration, args\.seed\)/);
assert.match(hfWorker, /def build_ltx_predict_arguments/);
execFileSync(process.env.HF_VIDEO_PYTHON || "python3", [
  "scripts/tests/hf-space-video-adapter.test.py",
], { stdio: "inherit" });

console.log("Video provider download origin, byte boundaries and WAN/LTX adapter tests passed.");
