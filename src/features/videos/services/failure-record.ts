/**
 * The structured record of why a video failed, and how to read one that does not exist yet.
 *
 * Until now a failed row carried error_message and error_details as free English sentences, and the
 * quality review as a map of check names. That is enough to say "it failed" and not enough to say "the
 * font broke on this word at 00:12, in the source text rather than the machinery". The per-video page
 * needs the second sentence, so the worker writes this record at each failure point and the page reads it.
 *
 * Two rules the reader keeps, because the rows that matter most are the old ones:
 * - A row with no record is not an error. It is the old format, and the page says so and still offers
 *   every action. A page that shows an empty reason for the oldest failures reads as broken on day one.
 * - An unknown version is read as far as it can be, never dropped. A newer worker writing a shape this
 *   reader does not know must still leave the reason readable.
 */

export const FAILURE_RECORD_VERSION = 1;

export type FailureKind =
  | "glyph"
  | "missing_asset"
  | "no_output"
  | "narration_text"
  | "provider"
  | "approval"
  | "unknown";

/** Where the defect lives. A broken glyph from bad text and one from a missing font look the same on
 *  screen and need opposite fixes, and the worker is the only place that knows which. */
export type FailureOrigin = "source_content" | "machinery" | "unknown";

export type FailureRecord = {
  version: number;
  kind: FailureKind;
  /** The pipeline step that failed, as the worker names it. */
  step: string;
  origin: FailureOrigin;
  /** The word or asset the defect is on, when it has one. */
  subject?: string | null;
  /** Position of the defect inside the video, in seconds, when it has one. */
  atSeconds?: number | null;
  /** The row the defect came from, so a text fix can write back to it. */
  sourceRowId?: string | null;
  /** Which attempt this record is from. Three identical records with different attempts say
   *  "deterministic", not "unlucky". */
  attempt?: number | null;
  workerRunId?: string | null;
  recordedAt: string;
};

const KINDS: FailureKind[] = ["glyph", "missing_asset", "no_output", "narration_text", "provider", "approval", "unknown"];
const ORIGINS: FailureOrigin[] = ["source_content", "machinery", "unknown"];

export type FailureRead =
  | { state: "record"; record: FailureRecord }
  | { state: "legacy"; legacyMessage: string; headingAr: string }
  | { state: "none" };

/**
 * Read whatever the row has. `raw` is the stored record (already parsed from jsonb, or absent), and
 * `legacyMessage` is the old error_message the worker wrote before this record existed.
 */
export function readFailure(raw: unknown, legacyMessage?: string | null): FailureRead {
  if (raw && typeof raw === "object") {
    const value = raw as Record<string, unknown>;
    const kind = KINDS.includes(value.kind as FailureKind) ? (value.kind as FailureKind) : "unknown";
    const origin = ORIGINS.includes(value.origin as FailureOrigin) ? (value.origin as FailureOrigin) : "unknown";
    return {
      state: "record",
      record: {
        version: typeof value.version === "number" ? value.version : 0,
        kind,
        step: typeof value.step === "string" ? value.step : "",
        origin,
        subject: typeof value.subject === "string" ? value.subject : null,
        atSeconds: typeof value.atSeconds === "number" ? value.atSeconds : null,
        sourceRowId: typeof value.sourceRowId === "string" ? value.sourceRowId : null,
        attempt: typeof value.attempt === "number" ? value.attempt : null,
        workerRunId: typeof value.workerRunId === "string" ? value.workerRunId : null,
        recordedAt: typeof value.recordedAt === "string" ? value.recordedAt : "",
      },
    };
  }
  const legacy = (legacyMessage ?? "").trim();
  if (legacy) {
    return {
      state: "legacy",
      legacyMessage: legacy,
      headingAr: "سبب قديم بصيغة أقل تفصيلًا — سُجّل قبل إضافة السجل المنظّم. الإجراءات متاحة كما هي.",
    };
  }
  return { state: "none" };
}

const KIND_AR: Record<FailureKind, string> = {
  glyph: "خط غير مدعوم في النص",
  missing_asset: "ملف أو أصل غير موجود",
  no_output: "لم يُنتج ملف فيديو",
  narration_text: "النص لا يصلح للتلاوة",
  provider: "فشل مزود التوليد",
  approval: "لم يجتز فحص الاعتماد",
  unknown: "فشل غير مصنّف",
};

/** One plain-Arabic sentence for the page. No status codes, no stack traces. */
export function describeFailureAr(read: FailureRead): string {
  if (read.state === "none") return "لا يوجد سبب مسجّل لهذا الصف.";
  if (read.state === "legacy") return read.legacyMessage;
  const { record } = read;
  const parts = [KIND_AR[record.kind]];
  if (record.subject) parts.push(`«${record.subject}»`);
  if (typeof record.atSeconds === "number") parts.push(`عند ${formatSeconds(record.atSeconds)}`);
  const where =
    record.origin === "source_content"
      ? "الخلل في المحتوى نفسه، فإصلاح المصدر يمنع تكراره."
      : record.origin === "machinery"
        ? "الخلل في الماكينة لا في النص."
        : "لم يُحدد بعد هل الخلل في المحتوى أم في الماكينة.";
  const attempt = typeof record.attempt === "number" && record.attempt > 1 ? ` المحاولة ${record.attempt}.` : "";
  return `${parts.join(" — ")}. ${where}${attempt}`;
}

function formatSeconds(total: number): string {
  const safe = Math.max(0, Math.floor(total));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}
