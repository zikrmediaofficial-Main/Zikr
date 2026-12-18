import { getEditableAdminSettingDefinition } from "@/features/admin/config/settings-registry";

/**
 * The generation switch, read where it lives instead of inferred from something near it.
 *
 * The video dashboard used to say "التشغيل الداخلي: متاح" whenever the queue counts could be read, and
 * "غير متاح" only when the count query failed. That made the tile a claim about the health of an unrelated
 * query: it would have said "متاح" with generation switched off, and "غير متاح" while generation was
 * running, if the database hiccuped. A status tile that reports the health of its own read is the same
 * defect class as a sweep that judges a skeleton page and calls it clean.
 *
 * So this reads `video_automation_enabled` itself - the key the scheduler reads and the control centre
 * switches - and it follows the registry's own policy for that key: missing or unreadable is fail-closed,
 * which is what the worker does, so the tile says so rather than guessing "on".
 */

export const AUTOMATION_SWITCH_KEY = "video_automation_enabled";

/** The label the settings registry gives the key, so this tile and the settings screen cannot drift apart. */
export const AUTOMATION_SWITCH_LABEL =
  getEditableAdminSettingDefinition(AUTOMATION_SWITCH_KEY)?.label ?? "توليد الفيديوهات تلقائيًا";

export type AutomationSwitchState = "on" | "off" | "unset" | "unreadable";

export type AutomationSwitchReading = {
  state: AutomationSwitchState;
  /** What the tile prints in the value slot. Never a number, so it cannot be mistaken for a count. */
  valueAr: string;
  /** Why, in the same words the switch itself uses. */
  noteAr: string;
  tone: "success" | "danger" | "warning" | "neutral";
};

/** The stored value as the scheduler reads it: a boolean, or the strings its own writer accepts. */
export function parseAutomationSwitch(raw: unknown): boolean | null {
  if (typeof raw === "boolean") return raw;
  if (typeof raw === "string") {
    const normalized = raw.trim().toLowerCase();
    if (normalized === "true") return true;
    if (normalized === "false") return false;
  }
  return null;
}

export type AutomationSwitchRead =
  | { ok: true; found: boolean; value?: unknown }
  | { ok: false; reasonAr: string };

export function readAutomationSwitch(read: AutomationSwitchRead): AutomationSwitchReading {
  if (!read.ok) {
    // The read failed. This is not "off" and it is not "on": the tile must not resolve a failure to a state.
    return { state: "unreadable", valueAr: "غير معروف", noteAr: "تعذر قراءة مفتاح التوليد", tone: "neutral" };
  }
  if (!read.found) {
    // The registry's missingValuePolicy for this key is fail-closed: the worker stops without the row.
    // The value slot says stopped, not "not configured": the row's absence is a fault, and the fact a
    // person has to act on is that nothing is generating. «غير مضبوط» alone reads like housekeeping.
    return { state: "unset", valueAr: "متوقف", noteAr: "الإعداد غير مضبوط، والعامل متوقف احترازيًا", tone: "danger" };
  }
  const parsed = parseAutomationSwitch(read.value);
  if (parsed === null) {
    return { state: "unset", valueAr: "متوقف", noteAr: "قيمة التوليد غير مفهومة، والعامل متوقف احترازيًا", tone: "danger" };
  }
  return parsed
    ? { state: "on", valueAr: "مفتوح", noteAr: "التوليد مفتوح من مركز التحكم بالنشر", tone: "success" }
    // Off is a decision, not a fault: amber, so red stays for the states where something is wrong.
    : { state: "off", valueAr: "مقفول", noteAr: "التوليد مقفول من مركز التحكم بالنشر", tone: "warning" };
}
