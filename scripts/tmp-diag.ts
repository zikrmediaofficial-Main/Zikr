import { inspectVideoQueueItemExternalApproval } from "../src/features/videos/services/video-publish-approval";
const K = process.argv[2];
const H = { apikey: K, Authorization: `Bearer ${K}` };
const base = "https://zqtssvlvmkzeeyqghqfk.supabase.co/rest/v1";
const ids = ["b5848683-b1f1-4691-966b-047462b60725", "a194a874-ccd4-4538-b4e6-62430a085daa"];
async function main() {
const q = await (await fetch(`${base}/social_publish_queue?id=in.(${ids.join(",")})&select=id,content_type,content_id,video_url,status,target_platforms,metadata,updated_at,scheduled_at,created_at`, { headers: H })).json();
for (const item of q as any[]) {
  const req = (await (await fetch(`${base}/video_generation_requests?id=eq.${item.content_id}&select=id,status,category,video_url,source_hash,content_hash,template_version,content`, { headers: H })).json())[0];
  const d = inspectVideoQueueItemExternalApproval({ contentType: item.content_type, contentId: item.content_id, queuedVideoUrl: item.video_url, request: req ?? null });
  console.log(JSON.stringify({ queue: item.id.slice(0,8), status: item.status, sched: item.scheduled_at, diag: d }, null, 1));
}
}
main();
