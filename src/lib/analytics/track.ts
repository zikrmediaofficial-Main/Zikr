"use client";

/**
 * The single first-party analytics layer.
 *
 * Every behaviour event goes through `trackBehavior`, which fans out to:
 *   1. `user_behavior` in Supabase (signed-in users only; RLS scopes each row to its owner),
 *   2. GA4 through the existing GTM container, when `gtag` is on the page.
 *
 * Nothing is sent before the visitor is signed in (for the database) or before consent has
 * let GTM load (for GA). Events are queued and flushed in small batches so a page view costs
 * one request, not one per scroll.
 */

import { createClient } from "@/lib/supabase/client";
import { buildBehaviorRow, describeRoute, type BehaviorAction, type BehaviorRow, type ContentRef } from "./route-content";

type GtagWindow = Window & { gtag?: (...args: unknown[]) => void };

const MAX_QUEUE = 25;
const FLUSH_INTERVAL_MS = 15_000;
const FLUSH_BATCH = 20;

let queue: BehaviorRow[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let listenersAttached = false;
let flushing = false;

function gtagEvent(action: BehaviorAction, ref: ContentRef, metadata?: Record<string, unknown>) {
  const gtag = (window as GtagWindow).gtag;
  if (typeof gtag !== "function") return;
  gtag("event", `zikr_${action}`, {
    content_type: ref.contentType,
    content_ref: ref.ref ?? "",
    ...(metadata ?? {}),
  });
}

async function flush(): Promise<void> {
  if (flushing || queue.length === 0) return;
  const batch = queue.splice(0, FLUSH_BATCH);
  flushing = true;
  try {
    const supabase = createClient();
    const { data } = await supabase.auth.getUser();
    const userId = data?.user?.id;
    // Anonymous visitors are not recorded: the table is per-account, and RLS requires an owner.
    if (!userId) return;
    const { error } = await supabase
      .from("user_behavior")
      .insert(batch.map(row => ({ ...row, user_id: userId })));
    if (error) queue = batch.concat(queue).slice(-MAX_QUEUE);
  } catch {
    queue = batch.concat(queue).slice(-MAX_QUEUE);
  } finally {
    flushing = false;
    if (queue.length > 0) scheduleFlush();
  }
}

function scheduleFlush() {
  if (flushTimer !== null) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flush();
  }, FLUSH_INTERVAL_MS);
}

function attachFlushListeners() {
  if (listenersAttached) return;
  listenersAttached = true;
  window.addEventListener("pagehide", () => void flush(), { passive: true });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") void flush();
  });
}

/**
 * Record one behaviour event. Safe to call anywhere in the client tree: it no-ops during
 * server rendering, inside excluded areas, and when the queue is full of newer events.
 */
export function trackBehavior(
  action: BehaviorAction,
  ref: ContentRef,
  options: { durationSeconds?: number; metadata?: Record<string, unknown>; path?: string } = {},
): void {
  if (typeof window === "undefined") return;
  if (options.path && describeRoute(options.path) === null) return;

  gtagEvent(action, ref, options.metadata);
  queue.push(buildBehaviorRow(action, ref, options));
  if (queue.length > MAX_QUEUE) queue = queue.slice(-MAX_QUEUE);
  attachFlushListeners();
  scheduleFlush();
  if (queue.length >= FLUSH_BATCH) void flush();
}

/** Track the current route as a view, mapped through `describeRoute`. */
export function trackRouteView(pathname: string, durationSeconds?: number): void {
  const ref = describeRoute(pathname);
  if (!ref) return;
  trackBehavior("view", ref, { durationSeconds, path: stripForMetadata(pathname) });
}

function stripForMetadata(pathname: string): string {
  return pathname.split("?")[0] ?? pathname;
}

/** Test seam: drain the queue immediately. */
export async function flushBehaviorQueue(): Promise<void> {
  await flush();
}
