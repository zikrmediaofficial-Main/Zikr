/**
 * Handing the month's reminders to the phone.
 *
 * This is the only part that touches the device, and it uses the same native bridge
 * the prayer alerts already use (`window.zikrNative.scheduleLocalNotification`), so
 * Ramadan does not introduce a second notification mechanism or a second sound
 * setting. On the web there is no bridge, and the section says so instead of showing
 * a toggle that does nothing.
 */

import { getNativeAudio } from "@/lib/audio/config";
import {
  RAMADAN_NOTIFICATION_IDS,
  type RamadanNotificationEntry,
} from "@/features/ramadan/services/ramadan-notification-plan";

export {
  RAMADAN_NATIVE_ID_BASE,
  RAMADAN_NOTIFICATION_IDS,
  RAMADAN_NOTIFICATION_SLOTS,
  buildRamadanNotificationPlan,
} from "@/features/ramadan/services/ramadan-notification-plan";
export type {
  RamadanNotificationEntry,
  RamadanNotificationInput,
  RamadanNotificationKind,
} from "@/features/ramadan/services/ramadan-notification-plan";

type NativeBridge = {
  scheduleLocalNotification?: (notification: {
    id: number;
    title: string;
    body: string;
    scheduleAt: string;
    sound?: string;
    channelId?: string;
  }) => Promise<void>;
  cancelLocalNotifications?: (ids: number[]) => Promise<void>;
};

function nativeBridge(): NativeBridge | null {
  if (typeof window === "undefined") return null;
  return (window as Window & { zikrNative?: NativeBridge }).zikrNative ?? null;
}

export function ramadanNotificationsSupported(): boolean {
  return Boolean(nativeBridge()?.scheduleLocalNotification);
}

/**
 * What to tell the reader after an attempt to schedule.
 *
 * "on" only when every reminder the plan asked for is on the device. A partial
 * result names how many landed, because "on" with three of thirty set is the same
 * lie in a smaller size, and zero is a failure the reader has to hear about: the
 * console is a message to us, not to them.
 */
export type RamadanNotificationOutcome =
  | { status: "idle" | "scheduling" }
  | { status: "on" | "partial" | "failed"; scheduled: number; planned: number };

export function ramadanNotificationOutcome(scheduled: number, planned: number): RamadanNotificationOutcome {
  if (!Number.isFinite(planned) || planned <= 0) return { status: "idle" };
  // A count that is not a number is not a success: Math.round(NaN) survives every
  // comparison below and would have read as "on".
  const counted = Number.isFinite(scheduled) ? Math.round(scheduled) : 0;
  const landed = Math.max(0, Math.min(counted, planned));
  if (landed === 0) return { status: "failed", scheduled: 0, planned };
  if (landed < planned) return { status: "partial", scheduled: landed, planned };
  return { status: "on", scheduled: landed, planned };
}

/**
 * Replace whatever Ramadan reminders exist on the device with this plan. The old
 * ones are cancelled only once the new plan has been resolved, so a failed lookup
 * cannot leave the reader with nothing.
 */
export async function scheduleRamadanNotifications(
  entries: RamadanNotificationEntry[],
): Promise<{ supported: boolean; scheduled: number }> {
  const native = nativeBridge();
  if (!native?.scheduleLocalNotification) return { supported: false, scheduled: 0 };

  await native.cancelLocalNotifications?.(RAMADAN_NOTIFICATION_IDS);
  const audio = getNativeAudio("dhikr");
  let scheduled = 0;
  for (const entry of entries) {
    try {
      await native.scheduleLocalNotification({
        id: entry.id,
        title: entry.titleAr,
        body: entry.bodyAr,
        scheduleAt: entry.at.toISOString(),
        ...(audio.sound ? { sound: audio.sound } : {}),
        channelId: audio.channelId,
      });
      scheduled += 1;
    } catch (error) {
      console.warn("[ramadan] Could not schedule a reminder", entry.kind, error);
    }
  }
  return { supported: true, scheduled };
}

export async function cancelRamadanNotifications(): Promise<void> {
  const native = nativeBridge();
  await native?.cancelLocalNotifications?.(RAMADAN_NOTIFICATION_IDS);
}

const STORAGE_KEY = "zikr.ramadan.notifications.v1";

export function readRamadanNotificationPreference(storage: Pick<Storage, "getItem"> | null | undefined): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(STORAGE_KEY) === "on";
  } catch {
    return false;
  }
}

export function writeRamadanNotificationPreference(
  enabled: boolean,
  storage: Pick<Storage, "setItem"> | null | undefined,
): void {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, enabled ? "on" : "off");
  } catch {
    // Storage blocked: the choice simply will not be remembered.
  }
}
