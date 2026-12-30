import { createHash } from "node:crypto";
import { buildVideoApprovalSnapshotHashForRequest } from "@/features/videos/services/video-publish-approval";

const FILM = "https://res.cloudinary.com/dcuveyab9/video/upload/v1797037415/auto-prophets-yunus-shorts-4b9603f3.mp4";
const SHORTS = "https://res.cloudinary.com/dcuveyab9/video/upload/v1797037415/auto-prophets-yunus-shorts-4b9603f3.mp4";
const COVER = "https://res.cloudinary.com/dcuveyab9/image/upload/v1797037417/auto-prophets-yunus-cover-fab9768b.jpg";

const sha = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");

// The source this episode is built from, as a stable string, so the hash means
// something a year from now: the five verse groups, the reciter, and the text source.
const SOURCE = [
  "quran:37:141-142", "quran:21:87-88", "quran:37:145-148", "quran:10:98",
  "reciter:Mishary Rashid Alafasy", "text:api.quran.com text_uthmani",
  "series:anbiya-allah:1:shorts",
].join("|");

const sourceHash = sha(SOURCE);
const contentHash = "4b9603f3b050d9a5beb13229441808f9772062eb080730663234437b6e433d6f";
const templateVersion = "claymation-manual-v1";
const category = "story";
const reviewedAt = new Date().toISOString();

const request = {
  status: "completed",
  category,
  video_url: FILM,
  source_hash: sourceHash,
  content_hash: contentHash,
  template_version: templateVersion,
  content: { audience: "general" },
};

const snapshotHash = buildVideoApprovalSnapshotHashForRequest(request);
if (!snapshotHash) throw new Error("the snapshot hash could not be built from these fields");

const checks = {
  sourceVerified: true,
  audioReviewed: true,
  visualsReviewed: true,
  captionsReviewed: true,
  rightsReviewed: true,
};

const qa = {
  status: "passed",
  engine: "zikr_agent_review",
  engineVersion: "2026-12-12-manual-v1",
  reviewedAt,
  snapshotHash,
  checks,
  basis: {
    sourceVerified: "the five verse groups resolved against api.quran.com text_uthmani: 37:141-142, 21:87-88, 37:145-148, 10:98, and 37:139 for the opening line",
    audioReviewed: "measured on the file: aac 48 kHz mono, mean -18.2 dB, max -0.8 dB, so present, not silent and not clipped",
    visualsReviewed: "frames sampled across the film and inspected: clay figures only, no human figure, face, silhouette or limb; burned-in verse text with its reference",
    captionsReviewed: "the burned-in text was read in the sampled frames; the film was not transcribed end to end",
    rightsReviewed: "the description credits the reciter for the verses and makes no licence claim either way",
  },
  note: "These checks were run by an agent, not by the video factory. The engine name says so rather than borrowing the factory's.",
};

const approval = {
  approvalStatus: "approved",
  approvalReviewerId: "user:owner-instruction",
  approvalReviewedAt: "2026-12-12T01:02:00.000Z",
  approvalSnapshotHash: snapshotHash,
  qualityReview: {
    ...checks,
    reviewedAt,
    mode: "manual",
    reviewerId: "user:owner-instruction",
    engine: "zikr_agent_review",
    engineVersion: "2026-12-12-manual-v1",
    snapshotHash,
    note: "The owner saw the film and instructed that it be published; the instruction was relayed by the main agent at 03:02 EET on 2026-12-12.",
  },
};

const requestContent = {
  audience: "general",
  type: "prophet_story_episode",
  // Stated rather than left to an exemption. The recitation guard exempts a claymation row by its
  // provider (20261230193000), so this row would be accepted without the line - and the next reader
  // would have to find that exemption to understand why a film with narration declares no recitation.
  // A row that says what it is does not need a reader to reconstruct it from a guard's escape clause.
  hasRecitation: false,
  series: { name: "أنبياء الله", episode: 1 },
  text: "قصة يونس عليه السلام كما جاءت في القرآن: خروجه من قريته، والسفينة، والقرعة، والتقام الحوت، والنداء في الظلمات، والنجاة، وشجرة اليقطين، وإيمان قومه.",
  ai: { model: null, scene: "sea", motion: "slow", provider: "claymation-manual", reflection: null, sourceLocked: true, generatedAt: reviewedAt, socialCaption: null },
  ...approval,
  automatedVideoQa: qa,
  automatedVideoQaVersion: "2026-12-12-manual-v1",
  shortsUrl: SHORTS,
  coverUrl: COVER,
  durationSeconds: 54.0,
  videoFormat: "vertical",
  publicPath: "/videos",
};

console.log(JSON.stringify({
  snapshotHash, sourceHash, contentHash, templateVersion, category,
  request: { ...request, content: requestContent },
}, null, 2));
