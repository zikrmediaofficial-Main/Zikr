
import { stripArabicMarks } from '@/lib/search/arabic-marks';
import { APP_DOWNLOAD_SENTENCE_AR } from "./published-description-rewrite";
import { verseLabelIn } from "./social-image-card";
import { getManualReconciliationPlatforms, hasMalformedSocialPlatformResults, normalizeSocialPlatformResults } from "./platform-availability";
import { isSocialPlatformDeletionCurrent } from "./social-deletion-visibility";

export type WrittenGenerationRequest = {
 category: WrittenCategory;
 batchSize: number;
};

export function parseWrittenGenerationRequest(value: unknown):
 { ok: true; value: WrittenGenerationRequest } |
 { ok: false; reason: "invalid_body" | "invalid_category" | "invalid_batch_size" } {
 if (!value || typeof value !== "object" || Array.isArray(value)) {
  return { ok: false, reason: "invalid_body" };
 }
 const body = value as Record<string, unknown>;
 const rawCategory = body.category === undefined ? "auto" : body.category;
 const allowedCategories: readonly WrittenCategory[] = [
  "auto", "quran", "hadith", "dua", "story", "prophets", "companions", "knowledge", "kids",
 ];
 if (typeof rawCategory !== "string" || !allowedCategories.includes(rawCategory as WrittenCategory)) {
  return { ok: false, reason: "invalid_category" };
 }
 const rawBatchSize = body.batchSize ?? 1;
 if (typeof rawBatchSize !== "number" && typeof rawBatchSize !== "string") {
  return { ok: false, reason: "invalid_batch_size" };
 }
 if (typeof rawBatchSize === "string" && !/^\d+$/.test(rawBatchSize.trim())) {
  return { ok: false, reason: "invalid_batch_size" };
 }
 const batchSize = Number(rawBatchSize);
 if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 3) {
  return { ok: false, reason: "invalid_batch_size" };
 }
 return { ok: true, value: { category: rawCategory as WrittenCategory, batchSize } };
}

export type WrittenCategory = "auto" | "quran" | "hadith" | "dua" | "adhkar" | "story" | "prophets" | "companions" | "knowledge" | "kids";
export type WrittenSourceKind = Exclude<WrittenCategory, "auto" | "kids"> | "kids_story";
export type WrittenContentSource = { kind: WrittenSourceKind; id:string; title:string; sourceText:string; reference:string; publicPath:string; categoryLabel:string; sourceVerified:boolean; quoteRequired:boolean; ageGroup?: string; articleCategory?: string | null };

const WRITTEN_ARTICLE_CATEGORY_IDS = {
 quran: "1a551c16-fa1a-44e5-81c7-bee2d10e56e1",
 hadith: "dabec9c6-87d2-402d-a921-1df40f9e4e31",
 duas: "5a972563-1b2f-49e1-9d43-b52cc51a7bad",
 history: "85a70cc2-d366-4eba-9fa4-a6abebdde838",
 tazkiyah: "a28d9b3b-f9bd-4801-aa14-01a564cc1b54",
 fiqh: "b1811a2a-8ecd-4631-ac59-e7c4653a8d67",
 aqeedah: "c67d78e1-8580-497f-bce3-e22773f57327",
 family: "6fefb72c-f176-4c7d-a536-ac01522b2872",
 manhaj: "eebf8aad-0857-48dd-9df4-b71d0d3a8411",
} as const;

/**
 * Map only sources whose editorial shelf is established by the source table or the existing
 * published written-content corpus. Unknown story/library categories fail closed instead of
 * creating an article that the site publisher must refuse later.
 */
export function resolveWrittenArticleCategoryId(kind: WrittenSourceKind, sourceCategory?: string | null): string | null {
 const category = (sourceCategory ?? "").trim().toLowerCase();
 switch (kind) {
  case "quran":
   return WRITTEN_ARTICLE_CATEGORY_IDS.quran;
  case "hadith":
   return WRITTEN_ARTICLE_CATEGORY_IDS.hadith;
  case "dua":
  case "adhkar":
   return WRITTEN_ARTICLE_CATEGORY_IDS.duas;
  case "prophets":
  case "companions":
   return WRITTEN_ARTICLE_CATEGORY_IDS.history;
  case "story":
   if (category === "psychological" || category === "tazkiyah") return WRITTEN_ARTICLE_CATEGORY_IDS.tazkiyah;
   if (category === "history" || category === "prophets") return WRITTEN_ARTICLE_CATEGORY_IDS.history;
   if (category === "family") return WRITTEN_ARTICLE_CATEGORY_IDS.family;
   if (category === "quran") return WRITTEN_ARTICLE_CATEGORY_IDS.quran;
   if (category === "fiqh") return WRITTEN_ARTICLE_CATEGORY_IDS.fiqh;
   if (category === "aqeedah") return WRITTEN_ARTICLE_CATEGORY_IDS.aqeedah;
   if (category === "manhaj") return WRITTEN_ARTICLE_CATEGORY_IDS.manhaj;
   return null;
  case "knowledge":
   if (category === "tazkiyah") return WRITTEN_ARTICLE_CATEGORY_IDS.tazkiyah;
   if (category === "fiqh") return WRITTEN_ARTICLE_CATEGORY_IDS.fiqh;
   if (category === "aqeedah") return WRITTEN_ARTICLE_CATEGORY_IDS.aqeedah;
   if (category === "history") return WRITTEN_ARTICLE_CATEGORY_IDS.history;
   if (category === "family") return WRITTEN_ARTICLE_CATEGORY_IDS.family;
   if (category === "quran") return WRITTEN_ARTICLE_CATEGORY_IDS.quran;
   if (category === "manhaj") return WRITTEN_ARTICLE_CATEGORY_IDS.manhaj;
   return null;
  default:
   return null;
 }
}
export type WrittenPostDraft = { eligible:boolean; title:string; hook:string; reflection:string; question?:string | null; article?:string | null };

// A site article must be deep enough to stand on its own. 4,850 characters is 700 words at the
// measured 6.93 characters per Arabic word in the published corpus, so the floor is stated in
// characters and verified here rather than left to whatever the model produced.
export const WRITTEN_ARTICLE_LIMITS = { minChars:4850, maxChars:7000 };
export type PublishedWrittenArticle = { id: string; title: string; body: string };

/**
 * Two published articles on the same subject are duplicate content even when the words differ,
 * so the topic check compares the opening of the candidate against the opening of every
 * published article rather than the titles alone. Six-word shingles over the first paragraphs
 * are cheap, language-agnostic for Arabic, and insensitive to reordering.
 */
export const WRITTEN_DUPLICATE_OPENING_CHARS = 1200;
export const WRITTEN_DUPLICATE_OVERLAP = 0.6;

function arabicWords(value: string): string[] {
 return stripArabicMarks(value || "").match(/[\u0600-\u06FF0-9]+/g) ?? [];
}

function shingleSet(words: string[], size: number): Set<string> {
 const out = new Set<string>();
 for (let i = 0; i + size <= words.length; i += 1) out.add(words.slice(i, i + size).join(" "));
 return out;
}

export function writtenTextOverlap(left: string, right: string, size = 6): number {
 const a = shingleSet(arabicWords(left), size);
 const b = shingleSet(arabicWords(right), size);
 if (a.size === 0 || b.size === 0) return 0;
 let shared = 0;
 for (const shingle of a) if (b.has(shingle)) shared += 1;
 return shared / Math.min(a.size, b.size);
}

function normalizedTitle(value: string): string {
 return arabicWords(value).join(" ");
}

export function findPublishedWrittenOverlap(
 source: { title: string; sourceText: string },
 published: PublishedWrittenArticle[],
): { id: string; title: string; overlap: number; reason: "same_title" | "overlapping_opening" } | null {
 const candidateTitle = normalizedTitle(source.title);
 const opening = (source.sourceText || "").slice(0, WRITTEN_DUPLICATE_OPENING_CHARS);
 for (const article of published) {
  if (candidateTitle && candidateTitle === normalizedTitle(article.title)) {
   return { id: article.id, title: article.title, overlap: 1, reason: "same_title" };
  }
  const overlap = writtenTextOverlap(opening, (article.body || "").slice(0, WRITTEN_DUPLICATE_OPENING_CHARS));
  if (overlap >= WRITTEN_DUPLICATE_OVERLAP) {
   return { id: article.id, title: article.title, overlap, reason: "overlapping_opening" };
  }
 }
 return null;
}

export function normalizeWrittenCategory(value:string):WrittenCategory { const v=value.trim().toLowerCase(); return (["auto","quran","hadith","dua","adhkar","story","prophets","companions","knowledge","kids"] as string[]).includes(v)?v as WrittenCategory:"auto"; }
export function createWrittenAutomationKey(kind:string,id:string){return `written-v1:${kind}:${id}`;}
export function chooseWrittenSourceKind(
 availableKinds: readonly WrittenSourceKind[],
 category: WrittenCategory,
 hasKidsPostToday: boolean,
 randomIndex: number,
 allowKids = true,
): WrittenSourceKind | null {
 const allowedKinds = allowKids
  ? availableKinds
  : availableKinds.filter((kind) => kind !== "kids_story");
 if (allowedKinds.length === 0) return null;
 if (allowKids && category === "auto" && !hasKidsPostToday && allowedKinds.includes("kids_story")) {
  return "kids_story";
 }
 const eligibleKinds = allowKids && (category === "auto" || category === "kids") && hasKidsPostToday
  ? allowedKinds.filter((kind) => kind !== "kids_story")
  : allowedKinds;
 if (eligibleKinds.length === 0) return null;
 const index = Number.isFinite(randomIndex)
  ? Math.max(0, Math.min(eligibleKinds.length - 1, Math.floor(randomIndex)))
  : 0;
 return eligibleKinds[index] ?? null;
}

export function shouldBackfillKidsWrittenPost(
 sourceType: string,
 hasKidsPostToday: boolean,
 allowKids = true,
): boolean {
 const normalizedSourceType = typeof sourceType === "string" ? sourceType.trim().toLowerCase() : "";
 return normalizedSourceType !== "kids_story" || (allowKids && !hasKidsPostToday);
}

export function scheduleKidsBackfillWithinUtcDay(now: Date): string | null {
 const timestamp = now.getTime();
 if (!Number.isFinite(timestamp)) throw new Error("Invalid Kids backfill scheduling time.");
 const nextUtcDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
 const scheduledAt = timestamp + 5 * 60_000;
 return scheduledAt < nextUtcDay ? new Date(scheduledAt).toISOString() : null;
}

export function containsKidsPersonalDataSolicitation(value: string): boolean {
 const normalized = value
  .normalize("NFKC")
  .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
  .replace(/[أإآ]/g, "ا")
  .replace(/ى/g, "ي")
  .toLowerCase()
  .replace(/\s+/g, " ")
  .trim();
 const personalData = "(?:اسم(?:ك(?: الكامل)?| مدرستك| ولي امرك| والديك)|رقم(?:ك| هاتفك| هاتف| الموبايل| جوالك| الجوال| التليفون(?:ك| المحمول| الارضي)?| تليفون(?:ك| المحمول| الارضي)?| الفون| فونك| الواتساب| الواتس اب| واتس اب| واتسابك| واتساب| ولي امرك)|موبايلك|تليفونك|فونك|عنوانك|عنوان (?:بيتك|منزلك)|مدرستك|بريدك(?: الالكتروني)?|ايميلك|كلمة المرور|كلمة السر|موقعك|مكانك|صورتك|صورك|صورة لك|صورة شخصية|حسابك|اسم المستخدم|بياناتك الشخصية|معلوماتك الشخصية|عمرك|سنك|تاريخ ميلادك|عيد ميلادك)";
 const askVerbs = "(?:ارسل(?:لي)?|ابعث(?:لي)?|ابعت(?:لي)?|ابعتي(?:لي)?|شارك|اكتب(?:لي)?|اذكر|قل لي|قوللي|قولي|اخبرني|اعطني|اديني|تعطيني|هات(?:لي)?|وريني|اترك|ضع|سجل|ادخل|ارسل لي|ابعث لي|ابعت لي|ارسال|مشاركة|تبعت(?:لي)?|ترسل(?:لي)?|تديني|تقولي|تكتب(?:لي)?)";
 const channels = "(?:واتساب|واتس اب|تيليجرام|تلجرام|انستجرام|سناب(?: شات)?|فيسبوك|ماسنجر|الخاص|رسالة خاصة)";
 const asksForData = new RegExp("(?:^|\\s)" + askVerbs + "(?:\\s+[^.!؟?]{1,30})?\\s+" + personalData, "u");
 const asksDirectly = new RegExp("(?:^|\\s)(?:ما(?:\\s+(?:هو|هي))?|ايه(?:\\s+(?:هو|هي))?|اين(?:\\s+(?:هو|هي))?|فين(?:\\s+(?:هو|هي))?|متى)\\s+" + personalData, "u");
 const asksEgyptianPersonalData = new RegExp("(?:^|\\s)" + personalData + "\\s+(?:ايه|كام|كم|فين|وين)(?:\\s|[؟?!.،,;:]|$)", "u");
 const asksEgyptianAge = /(?:^|\s)(?:عندك|عمرك|سنك)\s+(?:كام|كم)(?:\s+سنة)?(?:\s|[؟?!.،,;:]|$)|(?:^|\s)كام\s+سنة(?:\s+عندك)?(?:\s|[؟?!.،,;:]|$)/u;
 const asksEgyptianLocation = /(?:^|\s)(?:(?:فين|وين|اين)\s+(?:(?:انت|انتي)\s+)?(?:ساكن(?:ة)?|عايش(?:ة)?|بتسكن|بتعيش|بتدرس|بتروح(?:\s+المدرسة)?|بتسكني|بتعيشي)|(?:(?:انت|انتي)\s+)?(?:ساكن(?:ة)?|عايش(?:ة)?|بتسكن|بتعيش|بتدرس|بتروح(?:\s+المدرسة)?|بتسكني|بتعيشي)\s+(?:فين|وين)|(?:انت|انتي)\s+(?:فين|وين)|(?:فين|وين)\s+(?:انت|انتي))(?:\s|[؟?!.،,;:]|$)/u;
 const asksForContact = new RegExp("(?:^|\\s)(?:راسلني|تواصل معي|اتصل بي|قابلني|كلمني)(?:\\s+[^.!؟?]{1,30})?(?:" + channels + ")?", "u");
 const asksInEnglish = /\b(?:can i have|may i have|could i get|would you share|send|share|tell me|give me|write|enter|leave|dm|message|contact|call|meet|text me)\b[\s\S]{0,45}\b(?:your (?:full )?name|phone(?: number)?|home(?: address)?|address|school|email|password|location|photo|picture|selfie|account|username|whatsapp|telegram|instagram|snapchat|facebook|age|birthday|date of birth|where you live)\b/i;
 const asksDirectlyInEnglish = /\b(?:what(?:['’]s|\s+is)|where(?:['’]s|\s+is)|which(?:\s+is)?)\b[\s\S]{0,45}\byour\s+(?:full\s+)?(?:name|phone(?:\s+number)?|home(?:\s+address)?|address|school|email|password|location|photo|picture|selfie|account|username|whatsapp|telegram|instagram|snapchat|facebook|age|birthday|date\s+of\s+birth)\b/i;
 const asksForLocationInEnglish = /\bwhere\s+(?:do\s+you\s+live|are\s+you|do\s+you\s+study|are\s+you\s+studying|do\s+you\s+go\s+to\s+school)\b|\b(?:which|what)\s+school\s+(?:do\s+you\s+(?:attend|go\s+to)|are\s+you\s+(?:at|in))\b|\bhow\s+old\s+are\s+you\b/i;
 const englishSafetyWarning = /\b(?:do\s+not|don't|dont|never|should\s+not|shouldn't|must\s+not|mustn't|avoid)\s+(?:ask(?:\s+for)?|share|send|give|tell|write|enter|leave|dm|message|contact|call|meet|text|post|publish|reveal|provide)\b/i;
 const asksForPrivateChannel = /(?:^|\s)(?:ابعت(?:لي)?|ابعث(?:لي)?|ابعتي(?:لي)?|ارسل(?:لي)?|ابعث لي|ابعت لي|ابعتي لي|ارسل لي)(?:\s+[^.!؟?]{0,16})?(?:على\s+)?(?:الخاص|رسالة خاصة|واتساب|واتس اب|تيليجرام|تلجرام|انستجرام|سناب(?: شات)?|ماسنجر)(?:\s|$)/u;
 const privateEnglishContact = /\b(?:dm me|message me privately|contact me|call me|meet me|send (?:me )?(?:a )?(?:private )?dm|leave (?:me )?(?:a )?dm|(?:whatsapp|telegram|instagram|snapchat) me)\b/i;
 const englishClauses = normalized.split(/[.!?؟;,\n]+|\b(?:but|however|instead|then|and|or|also|as\s+well\s+as)\b/iu);
 const asksEnglish = englishClauses.some((clause) => {
  const candidate = clause.trim();
  if (!candidate || englishSafetyWarning.test(candidate)) return false;
  return asksInEnglish.test(candidate) ||
   asksDirectlyInEnglish.test(candidate) ||
   asksForLocationInEnglish.test(candidate) ||
   privateEnglishContact.test(candidate);
 });
 return asksForData.test(normalized) || asksDirectly.test(normalized) ||
  asksEgyptianPersonalData.test(normalized) || asksEgyptianAge.test(normalized) ||
  asksEgyptianLocation.test(normalized) || asksForContact.test(normalized) ||
  asksForPrivateChannel.test(normalized) || asksEnglish;
}

export function validateWrittenPostDraft(value:unknown):{ok:boolean;reason?:string}{
 if(!value||typeof value!=="object"||Array.isArray(value))return {ok:false,reason:"invalid_body"};
 const d=value as Record<string,unknown>;
 if(d.eligible!==true)return {ok:false,reason:d.eligible===false?"source_insufficient":"eligibility_required"};
 const title=typeof d.title==="string"?d.title.trim():"",hook=typeof d.hook==="string"?d.hook.trim():"",reflection=typeof d.reflection==="string"?d.reflection.trim():"";
 if(title.length<8||title.length>90)return {ok:false,reason:"title_length"};
 if(hook.length<12||hook.length>260)return {ok:false,reason:"hook_length"};
 if(reflection.length<70||reflection.length>900)return {ok:false,reason:"reflection_length"};
 if(!/[\u0600-\u06FF]/u.test(title+hook+reflection))return {ok:false,reason:"arabic_required"};
 if (d.question !== undefined && d.question !== null && typeof d.question !== "string") {
  return {ok:false,reason:"question_type"};
 }
 const question = typeof d.question === "string" ? d.question.trim() : "";
 if (question.length > 240) return {ok:false,reason:"question_length"};
 const generatedText=[title,hook,reflection,question].join("\n")
  .normalize("NFKC")
  .replace(/[\u064B-\u065F\u0670\u0640]/g,"")
  .replace(/[أإآ]/g,"ا")
  .replace(/ى/g,"ي")
  .replace(/\s+/g," ")
  .trim();
 const squash=(v:string)=>v.normalize("NFKC").replace(/[\u064B-\u065F\u0670\u0640]/g,"").replace(/[^\p{L}\p{N}]+/gu," ").trim();
 // Low-effort drafts repeat the same words in several fields; they read as filler and do not earn clicks.
 if(squash(title)===squash(hook)||squash(hook)===squash(reflection)||(question&&squash(question)===squash(hook)))return {ok:false,reason:"duplicate_fields"};
 if(/(?:قال\s+(?:رسول\s+الله|النبي|تعالى)|رواه|روى\s+\S+|حديث\s+قدسي|فتوى\s+قاطعة)/u.test(generatedText))return {ok:false,reason:"unattributed_religious_quote"};
 return {ok:true};
}

/**
 * The long-form body of a site article. Same editorial rules as the post contract, but the
 * body may carry the source's own quotations, so an attribution may only appear as often as
 * it already appears in the source text.
 */
export function validateWrittenArticleBody(value:unknown, sourceText:string):{ok:boolean;reason?:string}{
 if(typeof value!=="string")return {ok:false,reason:"article_missing"};
 const body=value.trim();
 if(body.length<WRITTEN_ARTICLE_LIMITS.minChars)return {ok:false,reason:"article_below_depth"};
 if(body.length>WRITTEN_ARTICLE_LIMITS.maxChars)return {ok:false,reason:"article_above_cap"};
 const arabic=(body.match(/[\u0600-\u06FF]/g)??[]).length;
 if(arabic/body.length<0.55)return {ok:false,reason:"article_not_arabic"};
 const seen=new Set<string>();
 for(const paragraph of body.split(/\n{2,}|\r?\n/)){
  const normalized=paragraph.replace(/\s+/g," ").trim();
  if(normalized.length<80)continue;
  if(seen.has(normalized))return {ok:false,reason:"article_repetitive"};
  seen.add(normalized);
 }
 const attribution=/(?:قال\s+الله|قال\s+رسول\s+الله|صلى\s+الله\s+عليه\s+وسلم|روى\s+(?:البخاري|مسلم)|عن\s+النبي)/gu;
 const allowed=((sourceText||"").match(attribution)??[]).length;
 if((body.match(attribution)??[]).length>allowed)return {ok:false,reason:"article_new_attribution"};
 return {ok:true};
}

export function buildWrittenPost(source:WrittenContentSource,draft:WrittenPostDraft){
 const quote=source.quoteRequired?`«${source.sourceText.trim()}»`:draft.reflection.trim();
 const reflection=source.quoteRequired?draft.reflection.trim():"";
 const question=typeof draft.question==="string"?draft.question.trim():"";
 // The app line the caption standard requires, and the same sentence the channel already publishes.
 // Never on a child-directed post: the film pipeline has the same rule for its on-screen CTA, and a
 // children's post is not a place to send anyone off the page.
 const appLine=source.kind==="kids_story"?"":APP_DOWNLOAD_SENTENCE_AR;
 return {title:draft.title.trim(),body:[draft.hook.trim(),quote,reflection,question,source.reference.trim(),appLine].filter(Boolean).join("\n\n"),publicPath:source.publicPath};
}

export function countUniqueWrittenContentReservations(
 articles: readonly Record<string, unknown>[],
 socialRows: readonly Record<string, unknown>[],
): number {
 const reservations = new Set<string>();
 const add = (row: Record<string, unknown>, kind: "article" | "social", index: number) => {
  const metadata = asWrittenRecord(row.metadata);
  const rawAutomationKey = kind === "article" ? metadata.automationKey : row.automation_key;
  if (typeof rawAutomationKey === "string" && rawAutomationKey.trim()) {
   reservations.add(rawAutomationKey.trim().replace(/^written-social-v1:/, "written-v1:"));
   return;
  }
  const source = asWrittenRecord(metadata.source);
  const sourceType = typeof source.type === "string" ? source.type.trim() : "";
  const sourceId = typeof source.id === "string" ? source.id.trim() : "";
  if (sourceType && sourceId) {
   reservations.add("written-v1:" + sourceType + ":" + sourceId);
   return;
  }
  const id = typeof row.id === "string" && row.id.trim() ? row.id.trim() : String(index);
  reservations.add(kind + ":" + id);
 };
 articles.forEach((row, index) => add(row, "article", index));
 socialRows.forEach((row, index) => add(row, "social", index));
 return reservations.size;
}

export function createWrittenSocialAutomationKey(kind: string, id: string) {
 return `written-social-v1:${kind}:${id}`;
}
/** Build an inclusive PostgREST cutoff for the historical written-article backfill. */
export function buildWrittenArticleBackfillCreatedAtFilter(cutoff: string): string {
 const parsedCutoff = new Date(cutoff);
 if (!Number.isFinite(parsedCutoff.getTime())) {
  throw new Error("Invalid written article backfill cutoff.");
 }
 return `created_at=gte.${encodeURIComponent(parsedCutoff.toISOString())}`;
}


export const WRITTEN_POST_TARGET_PLATFORM = "facebook";

/**
 * A written post has exactly one target: the Facebook page.
 *
 * It is queued only while that page's connection is authenticated. A row queued
 * for a platform that cannot publish is not content, it is a failure the owner
 * has to read and clean up, and on 12 December every written post queued that way
 * was doomed before it was written.
 */
export function writtenPostTargetPlatforms(connected: { facebook: boolean }): string[] {
 return connected.facebook ? [WRITTEN_POST_TARGET_PLATFORM] : [];
}

/** Refuse to build a written-post row with no target, naming the platform and why. */
export function assertWrittenPostTargets(targets: readonly string[]): string[] {
 const clean = targets
  .filter((value): value is string => typeof value === "string")
  .map(value => value.trim())
  .filter(Boolean);
 if (!clean.length) {
  throw new Error(
   "A written post was not queued: " + WRITTEN_POST_TARGET_PLATFORM +
   " is its only target and the page connection is not authenticated. Connect the page, then queue it.",
  );
 }
 return clean;
}

/**
 * A story row.
 *
 * The owner asked for a share to stories every day (2027-01-01). A Facebook story is not a post
 * with a caption: the API takes a photo or a video and nothing else, so the words have to be in the
 * picture. That is why this row carries its own 9:16 card and why its body is kept for the record
 * rather than sent - and why it is a separate upload: Meta refuses a photo that has already been
 * published as a post when it is used in a story.
 *
 * Its platform is still "facebook": a story is delivered by the same Page, with the same credential,
 * and the queue's platform list is a list of accounts, not of API edges. The content type is what
 * tells the publisher which call to make.
 */
export const STORY_CONTENT_TYPE = "story_post";

export function isStoryContentType(value: unknown): boolean {
  return typeof value === "string" && value.trim().toLowerCase() === STORY_CONTENT_TYPE;
}

export function createStoryAutomationKey(kind: string, id: string) {
 return `story-v1:${kind}:${id}`;
}

export function buildStorySocialQueuePayload(
 source: WrittenContentSource,
 draft: WrittenPostDraft,
 contentId: string,
 automationKey: string,
 now: string,
 targetPlatforms: readonly string[],
 scheduledAt: string = now,
) {
 const post = buildWrittenPost(source, draft);
 return {
  content_type: STORY_CONTENT_TYPE,
  content_id: contentId,
  title: post.title,
  body: post.body,
  image_url: null,
  video_url: null,
  target_platforms: assertWrittenPostTargets(targetPlatforms),
  status: "queued",
  scheduled_at: scheduledAt,
  published_at: null,
  error_message: null,
  metadata: {
   contentType: STORY_CONTENT_TYPE,
   publicPath: post.publicPath,
   // The caption is recorded, not sent: a story has no caption field, and a person reading the row
   // should still see what the picture says.
   storyCaption: post.body,
   ...(source.kind === "kids_story" ? {
    audience: "kids",
    kidsContentId: source.id,
    ageGroup: source.ageGroup ?? null,
   } : {}),
   source: {
    type: source.kind,
    id: source.id,
    title: source.title,
    reference: source.reference,
    verified: source.sourceVerified,
   },
   generation: {
    provider: "gemini",
    version: "written-story-v1",
    generatedAt: now,
   },
  },
  automation_key: automationKey,
  created_at: now,
  updated_at: now,
 };
}

export function buildWrittenSocialQueuePayload(
 source: WrittenContentSource,
 draft: WrittenPostDraft,
 articleId: string,
 automationKey: string,
 now: string,
 targetPlatforms: readonly string[],
 scheduledAt: string = now,
) {
 const post = buildWrittenPost(source, draft);
 return {
  content_type: "written_post",
  content_id: source.kind === "kids_story" ? source.id : articleId,
  title: post.title,
  body: post.body,
  image_url: null,
  video_url: null,
  target_platforms: assertWrittenPostTargets(targetPlatforms),
  status: "queued",
  scheduled_at: scheduledAt,
  published_at: null,
  error_message: null,
  metadata: {
   contentType: "written_post",
   publicPath: post.publicPath,
   ...(source.kind === "kids_story" ? {
    audience: "kids",
    kidsContentId: source.id,
    ageGroup: source.ageGroup ?? null,
   } : {}),
   source: {
    type: source.kind,
    id: source.id,
    title: source.title,
    reference: source.reference,
    verified: source.sourceVerified,
   },
   generation: {
    provider: "gemini",
    version: "written-facebook-v1",
    generatedAt: now,
   },
  },
  automation_key: automationKey,
  created_at: now,
  updated_at: now,
 };
}

/**
 * A story built from a post that has already published, rather than from a fresh draft.
 *
 * This is the fallback the publisher uses when the generator has not run: the day's story should not
 * stop on the day the writer stops, and the publisher runs on its own schedule and is green. The
 * words are the post's own, unchanged - the story is not a rewrite of a post, it is that post shown
 * again in a shape that fits a phone - and the source block is copied from the post's row so the
 * story records where its text came from, not where the copy came from.
 */
/**
 * A planned batch of posts: N of them, spread over a fixed set of hours.
 *
 * The owner asked for 24 image posts and said why the cadence matters: Facebook penalises bulk
 * posting and the page's reach is the thing being grown. So a batch is not "24 rows now" - it is 24
 * rows, each on a named hour, and a run fills the next free hour rather than dumping what it can.
 *
 * The plan is counted from the rows themselves, not from a counter: a row carries planBatch and
 * planIndex in its metadata, so "how many of the 24 exist and which are missing" is a read of the
 * queue, and a re-dispatch after a partial run resumes instead of doubling.
 */
export type WrittenPlanSlot = {
 index: number;
 dayOffset: number;
 hour: number;
 minute: number;
};

/** "09:00,11:00" -> hours and minutes. Anything malformed is dropped rather than guessed at. */
export function parseWrittenPlanSlots(spec: string | null | undefined): Array<{ hour: number; minute: number }> {
 const out: Array<{ hour: number; minute: number }> = [];
 for (const part of String(spec ?? "").split(",")) {
  const match = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(part);
  if (!match) continue;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) continue;
  out.push({ hour, minute });
 }
 return out.sort((left, right) => left.hour * 60 + left.minute - (right.hour * 60 + right.minute));
}

/**
 * The batch's whole timetable: slot n is day floor(n / slots.length), at that day's hours. Pure, so
 * the arithmetic can be asserted without a clock or a database.
 */
export function planWrittenSlots(input: { total: number; slots: ReadonlyArray<{ hour: number; minute: number }> }): WrittenPlanSlot[] {
 const total = Math.max(0, Math.trunc(Number(input.total) || 0));
 if (!input.slots.length) return [];
 const out: WrittenPlanSlot[] = [];
 for (let index = 0; index < total; index += 1) {
  const slot = input.slots[index % input.slots.length];
  out.push({ index, dayOffset: Math.floor(index / input.slots.length), hour: slot.hour, minute: slot.minute });
 }
 return out;
}

/**
 * Immediate mode: the same batch, the same indices, the same count - but the remaining slots are
 * scheduled inside a window starting now instead of across the timetable.
 *
 * The owner overruled the three-day spread on 2027-01-01 and asked for all 24 now. Nothing about the
 * batch changes except when each post is due: index i is now + i * spacing, so the posts queue in
 * order, a few seconds apart, and the publisher takes them one after another rather than in the same
 * second. The spacing never drops below a floor, because "immediate" is not a reason to fire 24
 * calls at once at an API that will answer by throttling us.
 */
export function planImmediateTimes(input: {
 total: number;
 now: Date;
 windowSeconds: number;
 minSpacingSeconds?: number;
}): string[] {
 const total = Math.max(0, Math.trunc(Number(input.total) || 0));
 if (total === 0) return [];
 const floor = Math.max(1, Math.trunc(Number(input.minSpacingSeconds ?? 5) || 5));
 const window = Math.max(0, Math.trunc(Number(input.windowSeconds) || 0));
 const spacing = Math.max(floor, Math.ceil(window / total));
 const start = input.now.getTime();
 return Array.from({ length: total }, (_, index) => new Date(start + index * spacing * 1000).toISOString());
}

/** The indices a batch already holds. A row without a usable index is ignored, not counted as zero. */
export function planTakenIndices(rows: ReadonlyArray<{ metadata?: unknown }>): number[] {
 const taken: number[] = [];
 for (const row of rows) {
  const metadata = row?.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
   ? row.metadata as Record<string, unknown>
   : {};
  const plan = metadata.plan && typeof metadata.plan === "object" && !Array.isArray(metadata.plan)
   ? metadata.plan as Record<string, unknown>
   : {};
  // planIndex is flat on the row so PostgREST can filter a batch with metadata->>planBatch; the
  // nested copy is what a person reads in the row.
  const index = Number(metadata.planIndex ?? plan.index);
  if (Number.isInteger(index) && index >= 0) taken.push(index);
 }
 return [...new Set(taken)].sort((left, right) => left - right);
}

/** The slots still to fill, in timetable order. */
export function nextFreePlanSlots(input: { plan: readonly WrittenPlanSlot[]; taken: readonly number[] }): WrittenPlanSlot[] {
 const taken = new Set(input.taken);
 return input.plan.filter((slot) => !taken.has(slot.index));
}

/**
 * The batch, as a person reads it: how many exist, how many are missing, and what is published.
 * Written to the run's own summary as well as the log, because "19 of 24, these five missing" has to
 * be answerable without opening the database.
 */
export function describePlanStatus(input: {
 batch: string;
 total: number;
 rows: ReadonlyArray<{ status?: string | null; scheduled_at?: string | null; published_at?: string | null; metadata?: unknown }>;
}): string[] {
 const taken = planTakenIndices(input.rows);
 const missing: number[] = [];
 for (let index = 0; index < input.total; index += 1) if (!taken.includes(index)) missing.push(index);
 const published = input.rows.filter((row) => row.status === "published").length;
 const failed = input.rows.filter((row) => row.status === "failed").length;
 const queued = input.rows.filter((row) => row.status === "queued" || row.status === "processing" || row.status === "partial").length;
 return [
  "**Planned batch `" + input.batch + "`** - " + taken.length + " of " + input.total + " exist.",
  "- published: " + published + ", queued: " + queued + ", failed: " + failed,
  missing.length
   ? "- missing slot indices: " + missing.join(", ")
   : "- every slot in the batch exists.",
  "- the daily target does not apply to a planned batch: its ceiling is the batch total.",
 ];
}

/**
 * A caption built without a model, from a row we already hold.
 *
 * The owner's ruling of 2027-01-01, after the model account ran out of quota and 24 posts died with
 * it: a post that needs nothing but content we own must never depend on a paid model. So there are
 * two deterministic shapes here, and neither invents a line.
 *
 * The article shape takes a post that was written on an earlier day - its hook, the opening of its
 * article, its reference - and assembles the caption from those parts. The reflection is the one
 * already written, not a fresh one; that is the difference the owner is told about, and it is the
 * only difference.
 *
 * The corpus shape takes a row (a verse, a hadith, a dua, a dhikr, a story) and builds the caption
 * out of the text and its reference, in the same order verse-caption.ts uses for films: the passage,
 * then the reference, then the app line. Nothing is added, so nothing can be wrong.
 */
export const DETERMINISTIC_CAPTION_MAX_CHARS = 900;

/** Whether a generation failure is the account running out, rather than the request being wrong. */
export function isModelQuotaError(value: unknown): boolean {
 const message = value instanceof Error ? value.message : String(value ?? "");
 return /\b429\b|resource_exhausted|exceeded your current quota|quota exceeded|rate limit/i.test(message);
}

function cutAtWord(text: string, maxChars: number): string {
 const clean = String(text ?? "").replace(/\s+/g, " ").trim();
 if (clean.length <= maxChars) return clean;
 const head = clean.slice(0, maxChars);
 const space = head.lastIndexOf(" ");
 return (space > 0 ? head.slice(0, space) : head).trim();
}

/** The label a Quran card and caption both use, taken from the row's own reference. */
export function verseLabelFromReference(reference: string): string | null {
 const label = verseLabelIn(reference);
 if (!label || !label.surah || !label.ayah.length) return null;
 return "سورة " + label.surah + " — " + (label.ayah.length > 1 ? "الآيات " : "الآية ") + label.ayah.join("-");
}

export function buildDeterministicPost(input: {
 kind: string;
 title: string;
 sourceText: string;
 reference: string;
 quoteRequired: boolean;
 appLine?: string;
}): { title: string; body: string } {
 const appLine = input.appLine ?? APP_DOWNLOAD_SENTENCE_AR;
 const passage = String(input.sourceText ?? "").trim();
 const reference = String(input.reference ?? "").trim();
 const label = input.kind === "quran" ? verseLabelFromReference(reference) : null;
 const title = (label ?? String(input.title ?? "").trim()) || reference;
 const lines: string[] = [];
 if (input.quoteRequired && passage) {
  lines.push("«" + cutAtWord(passage, DETERMINISTIC_CAPTION_MAX_CHARS) + "»");
 } else if (passage) {
  lines.push(cutAtWord(passage, DETERMINISTIC_CAPTION_MAX_CHARS));
 }
 if (reference) lines.push(reference);
 if (appLine) lines.push(appLine);
 return { title, body: lines.filter(Boolean).join("\n\n") };
}

/** The caption of a post built from an article that already published: its own words, in order. */
export function buildCaptionFromPublishedArticle(input: {
 summary: string;
 body: string;
 reference: string;
 appLine?: string;
 maxChars?: number;
}): string {
 const appLine = input.appLine ?? APP_DOWNLOAD_SENTENCE_AR;
 const max = Math.max(120, Math.trunc(Number(input.maxChars ?? DETERMINISTIC_CAPTION_MAX_CHARS) || DETERMINISTIC_CAPTION_MAX_CHARS));
 const lines: string[] = [];
 const hook = cutAtWord(input.summary, 260);
 if (hook) lines.push(hook);
 // The opening of the article, which is the part that reads as a post rather than as an article.
 const opening = cutAtWord(String(input.body ?? "").split(/\n\s*\n/).slice(0, 2).join("\n\n"), max);
 if (opening) lines.push(opening);
 const reference = String(input.reference ?? "").trim();
 if (reference && !opening.includes(reference)) lines.push("المرجع: " + reference);
 if (appLine) lines.push(appLine);
 return lines.filter(Boolean).join("\n\n");
}

/** A queue row built without a model call. Same shape as a drafted post, different provenance. */
export function buildDeterministicWrittenQueuePayload(input: {
 kind: string;
 contentId: string;
 title: string;
 body: string;
 publicPath: string;
 source: Record<string, unknown>;
 automationKey: string;
 now: string;
 scheduledAt: string;
 targetPlatforms: readonly string[];
 plan?: { batch: string; index: number } | null;
}) {
 return {
  content_type: "written_post",
  content_id: input.contentId,
  title: input.title,
  body: input.body,
  image_url: null,
  video_url: null,
  target_platforms: assertWrittenPostTargets(input.targetPlatforms),
  status: "queued",
  scheduled_at: input.scheduledAt,
  published_at: null,
  error_message: null,
  metadata: {
   contentType: "written_post",
   publicPath: input.publicPath,
   source: input.source,
   // Said plainly on the row: this caption was assembled, not written by a model. A reader must be
   // able to tell the two apart without opening the run log.
   generation: {
    provider: "deterministic",
    version: "written-deterministic-v1",
    generatedAt: input.now,
    model: null,
   },
   ...(input.plan
    ? { planBatch: input.plan.batch, planIndex: input.plan.index, plan: { batch: input.plan.batch, index: input.plan.index, slot: input.scheduledAt } }
    : {}),
  },
  automation_key: input.automationKey,
  created_at: input.now,
  updated_at: input.now,
 };
}

/**
 * Whether a row of a batch may be taken off the Page and posted again.
 *
 * This is the only decision in the codebase that can destroy something the owner cannot get back, so
 * it is a pure function with three answers and no defaults: a row is reposted only when it published
 * without a picture and we know exactly which post to delete. Everything else is either skipped (it
 * already has its picture, or it never published) or refused with a reason a person can act on.
 */
export type RepostDecision =
 | { action: "repost"; remoteId: string }
 | { action: "skip"; reason: string }
 | { action: "refuse"; reason: string };

export function repostDecision(input: {
 status?: string | null;
 imageUrl?: string | null;
 remoteId?: string | null;
}): RepostDecision {
 const status = String(input.status ?? "").trim();
 const imageUrl = String(input.imageUrl ?? "").trim();
 const remoteId = String(input.remoteId ?? "").trim();
 if (imageUrl) {
  return { action: "skip", reason: "it already has a picture, and a row with a picture is never touched" };
 }
 if (status !== "published") {
  return { action: "skip", reason: "it is not published (" + (status || "no status") + "), so there is no post to replace" };
 }
 if (!remoteId) {
  return { action: "refuse", reason: "it published without a picture but carries no Facebook post id, so there is nothing to delete and nothing I will guess at" };
 }
 return { action: "repost", remoteId };
}

/**
 * The batch, row by row, so the per-post report comes from the run itself.
 *
 * The owner asked to be told, post by post, where the words came from and whether a model wrote them.
 * That has to be readable from the run's own log and summary, because the queue table is not a public
 * surface and a report assembled from guesses is worse than no report.
 */
export function describePlanRows(rows: ReadonlyArray<{
 id?: string | null;
 status?: string | null;
 scheduled_at?: string | null;
 metadata?: unknown;
}>): string[] {
 const described = rows
  .map((row) => {
   const metadata = row?.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
    ? row.metadata as Record<string, unknown>
    : {};
   const plan = metadata.plan && typeof metadata.plan === "object" && !Array.isArray(metadata.plan)
    ? metadata.plan as Record<string, unknown>
    : {};
   const index = Number(metadata.planIndex ?? plan.index);
   const source = metadata.source && typeof metadata.source === "object" && !Array.isArray(metadata.source)
    ? metadata.source as Record<string, unknown>
    : {};
   const generation = metadata.generation && typeof metadata.generation === "object" && !Array.isArray(metadata.generation)
    ? metadata.generation as Record<string, unknown>
    : {};
   const image = metadata.image && typeof metadata.image === "object" && !Array.isArray(metadata.image)
    ? metadata.image as Record<string, unknown>
    : {};
   const plate = image.plate && typeof image.plate === "object" && !Array.isArray(image.plate)
    ? image.plate as Record<string, unknown>
    : {};
   return {
    index: Number.isInteger(index) ? index : Number.POSITIVE_INFINITY,
    line: [
     "- slot " + (Number.isInteger(index) ? index : "?"),
     String(row.id ?? ""),
     String(row.status ?? ""),
     "<- " + String(source.type ?? "?") + ":" + String(source.id ?? "?"),
     "provider=" + String(generation.provider ?? "none"),
     "plate=" + String(plate.id ?? "none"),
     "at " + String(row.scheduled_at ?? plan.slot ?? "?"),
    ].join(" "),
   };
  })
  .sort((left, right) => left.index - right.index)
  .map((entry) => entry.line);
 return described.length ? described : ["- no row of this batch exists yet."];
}

export function buildStoryFromPublishedPostPayload(input: {
 sourceRowId: string;
 /** The article or kids story the post itself was made from; the story carries the same source. */
 contentId?: string | null;
 title: string;
 body: string;
 publicPath: string;
 source: Record<string, unknown>;
 automationKey: string;
 now: string;
 targetPlatforms: readonly string[];
 scheduledAt?: string;
}) {
 return {
  content_type: STORY_CONTENT_TYPE,
  // The article id, not the post's queue-row id: the publisher's source check reads articles by this
  // id, and a row id there would record a source that does not exist as one that is not publishable.
  content_id: input.contentId ?? input.sourceRowId,
  title: input.title,
  body: input.body,
  image_url: null,
  video_url: null,
  target_platforms: assertWrittenPostTargets(input.targetPlatforms),
  status: "queued",
  scheduled_at: input.scheduledAt ?? input.now,
  published_at: null,
  error_message: null,
  metadata: {
   contentType: STORY_CONTENT_TYPE,
   publicPath: input.publicPath,
   storyCaption: input.body,
   // Which row the story was lifted from, so a person reading it can go and look at the post.
   builtFromPublishedPost: input.sourceRowId,
   source: input.source,
   generation: {
    provider: "written-content",
    version: "story-from-published-post-v1",
    generatedAt: input.now,
   },
  },
  automation_key: input.automationKey,
  created_at: input.now,
  updated_at: input.now,
 };
}

export function buildWrittenBackfillQueuePayload(input: {
 articleId: string;
 title: string;
 body: string;
 publicPath: string;
 sourceType: string;
 sourceId: string;
 sourceTitle?: string | null;
 sourceReference?: string | null;
 ageGroup?: string | null;
 originalCreatedAt?: string | null;
 automationKey: string;
 now: string;
 targetPlatforms: readonly string[];
 scheduledAt: string;
}) {
 const normalizedSourceType = typeof input.sourceType === "string"
  ? input.sourceType.trim().toLowerCase()
  : "";
 const isKidsStory = normalizedSourceType === "kids_story";
 if (isKidsStory && (
  !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(input.sourceId) ||
  !/^\/kids\/[a-z0-9-]+$/i.test(input.publicPath)
 )) {
  throw new Error("Kids backfill must retain a valid Kids source ID and /kids/ public path.");
 }
 if (isKidsStory && containsKidsPersonalDataSolicitation([input.title, input.body].join("\n"))) {
  throw new Error("Kids backfill must pass the child-safety content check.");
 }
 return {
  content_type: "written_post",
  content_id: isKidsStory ? input.sourceId : input.articleId,
  title: input.title,
  body: input.body,
  image_url: null,
  video_url: null,
  target_platforms: assertWrittenPostTargets(input.targetPlatforms),
  status: "queued",
  scheduled_at: input.scheduledAt,
  published_at: null,
  error_message: null,
  metadata: {
   contentType: "written_post",
   publicPath: input.publicPath,
   ...(isKidsStory ? {
    audience: "kids",
    kidsContentId: input.sourceId,
    ageGroup: input.ageGroup ?? null,
   } : {}),
   source: {
    type: normalizedSourceType,
    id: input.sourceId,
    title: input.sourceTitle || input.title,
    reference: input.sourceReference || "",
    verified: true,
   },
   generation: {
    provider: "gemini",
    version: "written-facebook-backfill-v1",
    importedFromArticleId: input.articleId,
    originalCreatedAt: input.originalCreatedAt ?? null,
   },
  },
  automation_key: input.automationKey,
  created_at: input.now,
  updated_at: input.now,
 };
}

export type KidsWrittenQueueRow = {
 id: string;
 content_type: string;
 content_id: string | null;
 title: string;
 body: string | null;
 status: string;
 target_platforms: string[] | null;
 published_at: string | null;
 metadata: Record<string, unknown> | null;
};

export type CurrentKidsStory = {
 id: string;
 slug: string;
 title_ar: string;
 // Optional: only the public kids feed selects them. Other callers build this shape from
 // rows that do not carry the English columns, and the post simply falls back to Arabic.
 title_en?: string | null;
 content_en?: string | null;
 age_group: string | null;
 type: string;
 published: boolean | null;
 is_active: boolean | null;
 metadata: Record<string, unknown> | null;
};

export type PublicKidsWrittenPost = {
 id: string;
 title: string;
 body: string;
 publishedAt: string;
 ageGroup: string | null;
 publicPath: string;
 sourceTitle: string | null;
 // The story this post was written from, in English. The post row itself is Arabic-only, so an
 // English reader saw six Arabic cards on /en/kids while the stories behind them already had
 // published English. These carry that English to the card; the post's own Arabic is untouched
 // and is still what renders when there is no English to show.
 sourceSlug: string | null;
 sourceTitleEn: string | null;
 sourceBodyEn: string | null;
 platforms: Array<"facebook" | "facebook_reels" | "youtube">;
};

export function asWrittenRecord(value: unknown): Record<string, unknown> {
 return value && typeof value === "object" && !Array.isArray(value)
  ? value as Record<string, unknown>
  : {};
}

export type KidsWrittenPublishQueueItem = Pick<
  KidsWrittenQueueRow,
  "content_type" | "content_id" | "title" | "body" | "metadata"
>;

export function isKidsAudience(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const audience = value.trim().toLowerCase();
  return audience === "kids" || audience === "kid" || audience === "children" || audience === "child";
}

function isKidsPublicPath(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const candidate = value.trim();
  if (!candidate) return false;

  let pathname = candidate;
  try {
    pathname = new URL(candidate, "https://zikr.invalid").pathname;
  } catch {
    pathname = candidate.split(/[?#]/, 1)[0];
  }

  // Queue/backfill metadata can be legacy or malformed. Decode a bounded
  // number of layers so double-encoded Kids routes cannot be relabeled as
  // general content. Malformed or excessively nested paths fail closed.
  for (let depth = 0; depth < 5; depth += 1) {
    let decoded: string;
    try {
      decoded = decodeURIComponent(pathname);
    } catch {
      return true;
    }
    if (decoded === pathname) break;
    pathname = decoded;
  }
  if (/%[0-9a-f]{2}/i.test(pathname)) return true;

  const normalizedSeparators = pathname
    .replace(/\\/g, "/")
    .replace(/\/+/g, "/");
  try {
    // Resolve dot segments only after decoding so encoded traversal cannot
    // hide a Kids route from the source-reservation check.
    pathname = new URL(normalizedSeparators, "https://zikr.invalid").pathname;
  } catch {
    return true;
  }

  pathname = pathname.replace(/\/+$/, "").toLowerCase();
  return pathname === "/kids" || pathname.startsWith("/kids/");
}

export function isKidsWrittenSourceReservation(value: unknown): boolean {
  const metadata = asWrittenRecord(value);
  const sourceMetadata = asWrittenRecord(metadata.source);
  const sourceTypes = [
    sourceMetadata.type,
    sourceMetadata.contentType,
    sourceMetadata.content_type,
    metadata.sourceType,
    metadata.source_type,
  ].map((candidate) => typeof candidate === "string" ? candidate.trim().toLowerCase() : "");
  const categories = [
    metadata.category,
    metadata.contentCategory,
    metadata.content_category,
    sourceMetadata.category,
    sourceMetadata.contentCategory,
    sourceMetadata.content_category,
  ];
  const automationKeys = [
    metadata.automationKey,
    metadata.sourceAutomationKey,
  ].map((candidate) => typeof candidate === "string" ? candidate.trim().toLowerCase() : "");

  return isKidsAudience(metadata.audience) ||
    isKidsAudience(sourceMetadata.audience) ||
    categories.some((category) => isKidsAudience(category) ||
      (typeof category === "string" && category.trim().toLowerCase() === "kids_story")) ||
    metadata.isKids === true ||
    metadata.is_kids === true ||
    sourceMetadata.isKids === true ||
    sourceMetadata.is_kids === true ||
    typeof metadata.kidsContentId === "string" ||
    typeof metadata.kids_content_id === "string" ||
    typeof sourceMetadata.kidsContentId === "string" ||
    typeof sourceMetadata.kids_content_id === "string" ||
    sourceTypes.includes("kids_story") ||
    automationKeys.some((key) =>
      key.startsWith("written-social-v1:kids_story:") ||
      key.startsWith("written-v1:kids_story:")
    ) ||
    isKidsPublicPath(metadata.publicPath) ||
    isKidsPublicPath(metadata.public_path) ||
    isKidsPublicPath(sourceMetadata.publicPath) ||
    isKidsPublicPath(sourceMetadata.public_path);
}

/** Reject a backfill row when any Kids marker conflicts with a non-Kids source type. */
export function isSafeWrittenBackfillSource(sourceType: string, metadata: unknown): boolean {
  const normalizedSourceType = typeof sourceType === "string" ? sourceType.trim().toLowerCase() : "";
  return normalizedSourceType === "kids_story" || !isKidsWrittenSourceReservation(metadata);
}

export function isKidsWrittenPostCandidate(
  row: { content_type?: unknown; metadata?: unknown; automation_key?: unknown },
): boolean {
  const contentType = typeof row.content_type === "string" ? row.content_type.trim().toLowerCase() : "";
  if (contentType !== "written_post") return false;
  const automationKey = typeof row.automation_key === "string" ? row.automation_key.trim().toLowerCase() : "";
  return isKidsWrittenSourceReservation(row.metadata) ||
    automationKey.startsWith("written-social-v1:kids_story:") ||
    automationKey.startsWith("written-v1:kids_story:");
}

const GENERAL_WRITTEN_SOURCE_TYPES = new Set([
  "quran",
  "hadith",
  "dua",
  "adhkar",
  "story",
  "prophets",
  "companions",
  "knowledge",
]);

/**
 * Return only positively classified general-audience written posts to social
 * managers who do not have Kids-management permission. Unknown legacy rows
 * fail closed; a Kids-source ID lookup supplements queue metadata markers.
 */
export function isWrittenPostVisibleToSocialManager(
  row: {
    content_type?: unknown;
    content_id?: unknown;
    metadata?: unknown;
    automation_key?: unknown;
  },
  kidsSourceIds: ReadonlySet<string> = new Set<string>(),
): boolean {
  const contentType = typeof row.content_type === "string" ? row.content_type.trim().toLowerCase() : "";
  if (contentType !== "written_post" || isKidsWrittenPostCandidate(row)) return false;

  const metadata = asWrittenRecord(row.metadata);
  const source = asWrittenRecord(metadata.source);
  const sourceType = typeof source.type === "string" ? source.type.trim().toLowerCase() : "";
  const sourceId = typeof source.id === "string" ? source.id.trim() : "";
  const contentId = typeof row.content_id === "string" ? row.content_id.trim() : "";
  const audience = metadata.audience;
  const rawPublicPath = typeof metadata.publicPath === "string"
    ? metadata.publicPath
    : typeof metadata.public_path === "string"
      ? metadata.public_path
      : "";
  const publicPath = rawPublicPath.trim();

  if (
    !GENERAL_WRITTEN_SOURCE_TYPES.has(sourceType) ||
    !sourceId ||
    !publicPath.startsWith("/") ||
    publicPath.startsWith("//") ||
    isKidsPublicPath(publicPath) ||
    (audience !== undefined && audience !== null &&
      (typeof audience !== "string" || !["general", "all", "public"].includes(audience.trim().toLowerCase()))) ||
    (contentId && kidsSourceIds.has(contentId)) ||
    kidsSourceIds.has(sourceId)
  ) {
    return false;
  }

  return true;
}

/**
 * A Kids marker on an unsupported non-video queue type must not fall through
 * the written-post approval gate as "not applicable". Video rows use their
 * separate generation/catalog approval path; written_post rows use the live
 * Kids source check below.
 */
export function isUnclassifiedKidsSocialQueueItem(
  row: { content_type?: unknown; metadata?: unknown; automation_key?: unknown },
): boolean {
  const contentType = typeof row.content_type === "string" ? row.content_type.trim().toLowerCase() : "";
  if (contentType === "written_post" || contentType.endsWith("_video")) return false;
  const automationKey = typeof row.automation_key === "string" ? row.automation_key.trim().toLowerCase() : "";
  return isKidsWrittenSourceReservation(row.metadata) ||
    automationKey.startsWith("written-social-v1:kids_story:");
}

export function isEligibleKidsWrittenPostForPublishing(
  row: KidsWrittenPublishQueueItem,
  source: CurrentKidsStory,
): boolean {
  const metadata = asWrittenRecord(row.metadata);
  const sourceMetadata = asWrittenRecord(metadata.source);
  const liveMetadata = asWrittenRecord(source.metadata);
  const kidsContentId = typeof metadata.kidsContentId === "string" ? metadata.kidsContentId : "";
  const rawPublicPath = typeof metadata.publicPath === "string" ? metadata.publicPath : "";
  const slug = typeof source.slug === "string" ? source.slug.trim() : "";
  const title = typeof row.title === "string" ? row.title.trim() : "";
  const body = typeof row.body === "string" ? row.body.trim() : "";
  const sourceTitle = typeof source.title_ar === "string" ? source.title_ar.trim() : "";

  return row.content_type === "written_post" &&
    Boolean(row.content_id) &&
    row.content_id === source.id &&
    Boolean(source.id) &&
    source.type === "story" &&
    source.published === true &&
    source.is_active === true &&
    liveMetadata.age_appropriate === true &&
    metadata.audience === "kids" &&
    kidsContentId === source.id &&
    sourceMetadata.type === "kids_story" &&
    sourceMetadata.id === source.id &&
    sourceMetadata.verified === true &&
    /^[a-z0-9-]+$/i.test(slug) &&
    rawPublicPath === "/kids/" + slug &&
    Boolean(title) &&
    Boolean(body) &&
    !containsKidsPersonalDataSolicitation([title, body, sourceTitle].filter(Boolean).join("\n"));
}

/** Re-check the live Kids source before exposing a previously published social post. */
function getConfirmedPublicWrittenPlatforms(
 row: KidsWrittenQueueRow,
): PublicKidsWrittenPost["platforms"] {
 const allowed = new Set(["facebook", "facebook_reels", "youtube"]);
 const metadata = asWrittenRecord(row.metadata);
 const rawResults = metadata.platformResults;
 if (hasMalformedSocialPlatformResults(rawResults)) return [];
 const results = normalizeSocialPlatformResults(rawResults);
 const manualReconciliationPlatforms = new Set(
  getManualReconciliationPlatforms({ ...metadata, sourceMediaMissing: false }),
 );
 const deletions = asWrittenRecord(metadata.platformDeletions);
 const targets = [...new Set((row.target_platforms ?? []).filter(
  (platform): platform is "facebook" | "facebook_reels" | "youtube" =>
   typeof platform === "string" && allowed.has(platform),
 ))];
 const isDeleted = (platform: string, deliveryRemoteId?: string) =>
  isSocialPlatformDeletionCurrent(
   deletions[platform],
   deliveryRemoteId,
   row.published_at,
  );
 // Only an absent/null field is legacy. A present but malformed ledger must
 // fail closed rather than optimistically exposing every requested platform.
 const hasResultLedger = rawResults !== undefined && rawResults !== null;
 if (hasResultLedger) {
  return targets.filter((platform) => {
   const result = asWrittenRecord(results[platform]);
   const remoteId = typeof result.remoteId === "string" ? result.remoteId.trim() : "";
   return targets.includes(platform) &&
    result.ok === true &&
    remoteId.length > 0 &&
    !manualReconciliationPlatforms.has(platform) &&
    !isDeleted(platform, remoteId);
  });
 }
 if (row.status !== "published") return [];
 return targets.filter((platform) => !manualReconciliationPlatforms.has(platform) && !isDeleted(platform));
}

export function buildPublicKidsWrittenPost(
 row: KidsWrittenQueueRow,
 source: CurrentKidsStory,
): PublicKidsWrittenPost | null {
 const metadata = asWrittenRecord(row.metadata);
 const sourceMetadata = asWrittenRecord(metadata.source);
 const liveMetadata = asWrittenRecord(source.metadata);
 const kidsContentId = typeof metadata.kidsContentId === "string" ? metadata.kidsContentId : "";
 const rawPublicPath = typeof metadata.publicPath === "string" ? metadata.publicPath : "";
 const slug = typeof source.slug === "string" ? source.slug.trim() : "";
 const title = typeof row.title === "string" ? row.title.trim() : "";
 const body = typeof row.body === "string" ? row.body.trim() : "";
 const sourceTitle = typeof source.title_ar === "string" ? source.title_ar.trim() : "";
 const publishedAt = typeof row.published_at === "string" ? row.published_at.trim() : "";
 const publicPath = "/kids/" + slug;
 const platforms = getConfirmedPublicWrittenPlatforms(row);
 if (
  row.content_type !== "written_post" ||
  (row.status !== "published" && row.status !== "partial") ||
  !row.id ||
  !row.content_id ||
  row.content_id !== source.id ||
  !source.id ||
  source.type !== "story" ||
  source.published !== true ||
  source.is_active !== true ||
  liveMetadata.age_appropriate !== true ||
  metadata.audience !== "kids" ||
  kidsContentId !== source.id ||
  sourceMetadata.type !== "kids_story" ||
  sourceMetadata.id !== source.id ||
  sourceMetadata.verified !== true ||
  !/^[a-z0-9-]+$/i.test(slug) ||
  rawPublicPath !== publicPath ||
  !title ||
  !body ||
  containsKidsPersonalDataSolicitation([title, body, sourceTitle].filter(Boolean).join("\n")) ||
  !publishedAt ||
  platforms.length === 0
 ) return null;
 return {
  id: row.id,
  title,
  body: body.slice(0, 4500),
  publishedAt,
  ageGroup: typeof source.age_group === "string" && source.age_group.trim() ? source.age_group.trim() : null,
  publicPath,
  sourceTitle: sourceTitle || null,
  sourceSlug: slug || null,
  sourceTitleEn: typeof source.title_en === "string" && source.title_en.trim() ? source.title_en.trim() : null,
  sourceBodyEn: typeof source.content_en === "string" && source.content_en.trim() ? source.content_en.trim() : null,
  platforms,
 };
}
