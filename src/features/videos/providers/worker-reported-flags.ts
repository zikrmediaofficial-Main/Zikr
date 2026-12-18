/**
 * What the video worker reported about itself on its last run.
 *
 * The admin page runs on Vercel and the worker runs on GitHub Actions, so the page cannot read the
 * worker's environment. It used to read WORKER_VIDEO_FLAGS, a hard-coded mirror of the workflow,
 * and that mirror is how the panel came to claim hf_wan was enabled while the router had no entry
 * for it. The worker now writes its effective flags with every run it records, and the panel reads
 * the newest one. The mirror stays only as a labelled fallback for a worker that has never run.
 */
import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";
import { ROUTED_SCENE_PROVIDERS } from "./provider-router";
import { WORKER_VIDEO_FLAGS } from "./worker-flags";

export type WorkerReportedFlags = {
  order: string[];
  aiEnabled: boolean;
  hfWanEnabled: boolean;
  clipLibraryEnabled: boolean;
  dryRun: boolean;
  dailyLimit: number;
  freeOnly: boolean;
  /** Providers the router can build in the worker's own commit, not the panel's idea of them. */
  routedSceneProviders: string[];
  /** When the worker recorded this, ISO instant. Null for the mirror fallback. */
  reportedAt: string | null;
  /** "worker" when it came from a run row, "mirror" when nothing has been reported. */
  source: "worker" | "mirror";
  /** Minutes since the worker reported, null for the mirror fallback. */
  ageMinutes: number | null;
};

function asStringArray(value: unknown): string[] | null {
  return Array.isArray(value) && value.every((item) => typeof item === "string") ? (value as string[]) : null;
}

function fromRow(metadata: Record<string, unknown> | null, reportedAt: string | null, now: number): WorkerReportedFlags | null {
  const raw = metadata && typeof metadata.workerFlags === "object" && metadata.workerFlags !== null
    ? (metadata.workerFlags as Record<string, unknown>)
    : null;
  if (!raw) return null;
  const order = asStringArray(raw.order);
  if (!order) return null;
  const reported = typeof raw.reportedAt === "string" ? raw.reportedAt : reportedAt;
  const ageMinutes = reported && Number.isFinite(Date.parse(reported))
    ? Math.max(0, Math.round((now - Date.parse(reported)) / 60_000))
    : null;
  return {
    order,
    aiEnabled: raw.aiEnabled === true,
    hfWanEnabled: raw.hfWanEnabled === true,
    clipLibraryEnabled: raw.clipLibraryEnabled === true,
    dryRun: raw.dryRun === true,
    dailyLimit: Number.isFinite(Number(raw.dailyLimit)) ? Number(raw.dailyLimit) : WORKER_VIDEO_FLAGS.dailyLimit,
    freeOnly: raw.freeOnly !== false,
    routedSceneProviders: asStringArray(raw.routedSceneProviders) ?? [...ROUTED_SCENE_PROVIDERS],
    reportedAt: reported ?? null,
    source: "worker",
    ageMinutes,
  };
}

export function mirrorFlags(): WorkerReportedFlags {
  return {
    order: [...WORKER_VIDEO_FLAGS.order],
    aiEnabled: WORKER_VIDEO_FLAGS.aiEnabled,
    hfWanEnabled: WORKER_VIDEO_FLAGS.hfWanEnabled,
    clipLibraryEnabled: WORKER_VIDEO_FLAGS.clipLibraryEnabled,
    dryRun: WORKER_VIDEO_FLAGS.dryRun,
    dailyLimit: WORKER_VIDEO_FLAGS.dailyLimit,
    freeOnly: true,
    routedSceneProviders: [...ROUTED_SCENE_PROVIDERS],
    reportedAt: null,
    source: "mirror",
    ageMinutes: null,
  };
}

/** The newest run the worker recorded, or the labelled mirror when it has never reported. */
export async function readWorkerReportedFlags(now: number = Date.now()): Promise<WorkerReportedFlags> {
  try {
    const rows = await supabaseServerAdminRequest<Array<{ finished_at: string | null; metadata: Record<string, unknown> | null }>>(
      "/rest/v1/video_automation_runs?select=finished_at,metadata&order=started_at.desc&limit=1",
    );
    const row = Array.isArray(rows) ? rows[0] : undefined;
    const reported = fromRow(row?.metadata ?? null, row?.finished_at ?? null, now);
    return reported ?? mirrorFlags();
  } catch {
    return mirrorFlags();
  }
}
