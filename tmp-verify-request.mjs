import { readFileSync, writeFileSync } from "node:fs";
import { videoContentHash, sourceHash } from "./src/features/videos/providers/content-hash.ts";

const clone = JSON.parse(readFileSync("/tmp/clone.json", "utf8"))[0];
const surahId = 108;
const cardText = "سورة الكوثر، الآيات ١-٣";
const key = "quran-qa:12:108";

const strip = ["automatedVideoQa","approvalReviewedAt","approvalReviewerId","approvalSnapshotHash","qualityReview","videoTechnicalQa","videoTechnicalQaStatus","stageTimingsMs","socialQueueEnqueueStatus","socialQueueEnqueueLastError","stagingCleanupDeferred","stagingCleanupEligibleAt","programScheduledAt","seriesOrdinal","approvalStatus"];
const content = { ...clone.content };
for (const k of strip) delete content[k];
Object.assign(content, {
  sourceId: `quran:${surahId}:1`,
  sourceUrl: `https://quran.com/${surahId}`,
  sourceLabel: "القرآن الكريم — سورة الكوثر كاملة — تلاوة عاقب عزيز (CC0 1.0)",
  reciterCode: "AaqibAzeez",
  reciterNameAr: "عاقب عزيز",
  reciterNameEn: "Aaqib Azeez",
  reciterSource: "wikimedia-commons-bundled",
  reciterLicence: "CC0 1.0",
  reciterLicenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
  surahId,
  ayahNumber: 1,
  textAr: cardText,
  audioUrl: `bundled-quran://surah/${String(surahId).padStart(3, "0")}`,
  audioSource: "bundled_quran_recitation",
  publicPath: `/quran/${surahId}`,
  automationKey: key,
  approvalStatus: "awaiting_automated_review",
  // A test request: it renders and is read, and it never reaches the site or social publisher.
  qaOnly: true,
});
delete content.audio;

const contentHash = videoContentHash({
  category: "quran",
  sourceId: content.sourceId,
  text: cardText,
  format: content.videoFormat === "horizontal" ? "horizontal" : "vertical",
  templateVersion: String(content.templateVersion),
  language: "ar",
  style: String(content.templateAssetKey),
});
const sourceHashValue = sourceHash({ sourceId: content.sourceId, sourceUrl: content.sourceUrl, text: cardText });
content.contentHash = contentHash;
content.sourceHash = sourceHashValue;

const row = {
  title: "سورة الكوثر — الآيات ١-٣",
  description: "تلاوة كاملة لسورة الكوثر من مصحف ذِكر، بصوت عاقب عزيز.",
  category: "quran",
  content,
  duration: 27,
  status: "pending",
  automation_key: key,
  content_hash: contentHash,
  source_hash: sourceHashValue,
  provider: "template",
  template_version: clone.template_version,
};
writeFileSync("/tmp/verify-row.json", JSON.stringify(row));
console.log(JSON.stringify({ key, contentHash, sourceHashValue, videoFormat: content.videoFormat, templateVersion: content.templateVersion, templateAssetKey: content.templateAssetKey, templateId: content.templateId, templateVersionId: content.templateVersionId }, null, 1));
