import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

// The force delete lives in the same handler as the safe delete and must stay
// owner-only, confirmed, reasoned, and it must copy the rows before removing them.
const route = stripComments(readFileSync("src/app/api/admin/videos/[id]/route.ts", "utf8"));
const forceStart = route.indexOf("if (body.force === true)");
assert.ok(forceStart > 0, "force branch must exist");
const forceBranch = route.slice(forceStart, forceStart + 6000);

assert.match(forceBranch, /profilePermission\(auth\.profile, 'security\.manage'\)/);
assert.match(forceBranch, /ownerAuth\.profile\.role !== 'admin' && ownerAuth\.profile\.role !== 'super_admin'/);
assert.match(forceBranch, /forceReason\.length < 3/);
// Snapshot before any delete call.
const snapshotAt = forceBranch.indexOf("video_generation.force_delete_snapshot");
const firstDeleteAt = forceBranch.indexOf("method: 'DELETE'");
assert.ok(snapshotAt > 0 && firstDeleteAt > snapshotAt, "snapshot must be recorded before deleting");
assert.match(forceBranch, /social_publish_queue\?content_id=eq\./);
assert.match(forceBranch, /videos\?metadata->>videoGenerationRequestId=eq\./);
assert.match(forceBranch, /mediaLeftInCloudinary/);
// The safe delete stays the default: the force branch only runs with an explicit flag.
assert.match(route, /if \(body\.confirmed !== true \|\| typeof body\.expectedUpdatedAt !== 'string'/);

// The admin UI exposes it only as an explicit owner button with confirm and reason.
const client = stripComments(readFileSync("src/features/admin/video-requests/components/admin-video-requests-client.tsx", "utf8"));
assert.match(client, /async function forceDeleteRequest/);
assert.match(client, /force: true, reason: reason\.trim\(\)/);
assert.match(client, /window\.confirm\(confirmation\)/);
assert.match(client, /window\.prompt\("اكتب سبب الحذف الإجباري/);

console.log("video-owner-force-delete: ok");
