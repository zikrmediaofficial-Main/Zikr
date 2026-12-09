/**
 * Durable record of a P08 technical and visual QA rejection.
 *
 * The gate throws before any render state is written, so a rejected render used to
 * leave only a sentence behind and the review screen then said "no P08 report", as if
 * the render had predated the gate. The rejection now carries its measured facts in
 * the error message, which the worker already persists as error_details, so the
 * review screen can show what was measured instead of guessing.
 */
export const TECHNICAL_QA_REPORT_MARKER = "p08-report:";

export type TechnicalQaRejectionReport = {
  stage: string;
  at: string;
  reasons: string[];
  facts: Record<string, unknown>;
};

const MAX_REPORT_CHARS = 900;

export function formatTechnicalQaRejection(report: TechnicalQaRejectionReport): string {
  const payload: TechnicalQaRejectionReport = {
    stage: String(report.stage ?? "").slice(0, 40),
    at: String(report.at ?? ""),
    reasons: (Array.isArray(report.reasons) ? report.reasons : [])
      .filter((reason): reason is string => typeof reason === "string")
      .map((reason) => reason.slice(0, 160))
      .slice(0, 6),
    facts: report.facts && typeof report.facts === "object" && !Array.isArray(report.facts)
      ? report.facts
      : {},
  };
  let json = "";
  try {
    json = JSON.stringify(payload);
  } catch {
    json = "";
  }
  if (json && json.length <= MAX_REPORT_CHARS) return TECHNICAL_QA_REPORT_MARKER + json;
  // Never emit a truncated JSON object: fall back to the reasons, which is the part a
  // reviewer needs, and drop the measured facts rather than write an unparseable row.
  const reduced = { stage: payload.stage, at: payload.at, reasons: payload.reasons, facts: {} };
  return TECHNICAL_QA_REPORT_MARKER + JSON.stringify(reduced);
}

export function parseTechnicalQaRejection(text: unknown): TechnicalQaRejectionReport | null {
  if (typeof text !== "string" || !text) return null;
  const index = text.lastIndexOf(TECHNICAL_QA_REPORT_MARKER);
  if (index < 0) return null;
  const raw = text.slice(index + TECHNICAL_QA_REPORT_MARKER.length);
  const end = raw.lastIndexOf("}");
  if (end < 0) return null;
  try {
    const parsed = JSON.parse(raw.slice(0, end + 1)) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return {
      stage: typeof parsed.stage === "string" ? parsed.stage : "",
      at: typeof parsed.at === "string" ? parsed.at : "",
      reasons: Array.isArray(parsed.reasons)
        ? parsed.reasons.filter((reason): reason is string => typeof reason === "string")
        : [],
      facts: parsed.facts && typeof parsed.facts === "object" && !Array.isArray(parsed.facts)
        ? parsed.facts as Record<string, unknown>
        : {},
    };
  } catch {
    return null;
  }
}
