import { evaluateVideoCatalogPublication } from "@/features/social/services/video-catalog-publication-policy";
import { buildVideoApprovalSnapshotHashForRequest } from "@/features/videos/services/video-publish-approval";
import { verifyApprovedMasterBytes } from "@/features/videos/services/master-file-digest";

const K = (await import("node:fs")).readFileSync("/home/sandbox/.vault/supabase-secret-api-key-zikr-project-zqtssvlvmkzeeyqghqfk-24b0c0/password", "utf8").trim();
const U = "https://zqtssvlvmkzeeyqghqfk.supabase.co/rest/v1";
const h = { apikey: K, Authorization: `Bearer ${K}` };
const get = async (path: string) => (await fetch(`${U}/${path}`, { headers: h })).json() as Promise<any[]>;

const REQUEST = "ef59d371-2d51-4176-9a1a-961c284e0cad";
const req = (await get(`video_generation_requests?id=eq.${REQUEST}&select=status,category,video_url,source_hash,content_hash,template_version,content`))[0];
const video = (await get(`videos?id=eq.a625ffb6-179c-4ca6-8918-843ab8353e5c&select=id,published,metadata`))[0];
const queue = (await get(`social_publish_queue?id=eq.edcbaab3-1804-4f38-ae49-ae6cb785c3d3&select=content_id,video_url,metadata`))[0];

const expected = buildVideoApprovalSnapshotHashForRequest(req);
console.log("request status:", req.status, "category:", req.category);
console.log("expected snapshot hash:", expected);
console.log("catalog qa hash:      ", video.metadata?.automatedVideoQa?.snapshotHash);
console.log("catalog published:    ", video.published);
console.log("queue content_id == request:", queue.content_id === REQUEST);

const decision = evaluateVideoCatalogPublication({
  contentId: queue.content_id,
  queuedVideoUrl: queue.video_url,
  requestAudience: (req.content as any)?.audience ?? null,
  queueAudience: queue.metadata?.audience ?? null,
  queueKidsContentQaStatus: queue.metadata?.kidsContentQaStatus ?? null,
  masterBytesVerified: (await verifyApprovedMasterBytes({ videoUrl: queue.video_url, requestContent: req.content, allowFilenameTag: true })).ok,
  row: { published: video.published, metadata: video.metadata },
});
console.log("gate:", JSON.stringify(decision));
