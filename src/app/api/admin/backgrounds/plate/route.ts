import { readFile } from "node:fs/promises";
import path from "node:path";

import { NextResponse } from "next/server";

import { requireAdminPermissionApi } from "@/features/admin/services/admin";
import store from "@/features/videos/data/background-store.json";
import type { BackgroundPlate } from "@/features/videos/services/background-store";

/**
 * One plate's picture, for the studio's library grid.
 *
 * The plates live in media/background-store/plates, which is not public: they are render inputs, not site
 * assets. So the admin serves them itself, by id from the store rather than by path from the request - a
 * route that took a path would read any file the process can read.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const access = await requireAdminPermissionApi("video.read");
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  const id = new URL(request.url).searchParams.get("id") ?? "";
  const plate = ((store.plates ?? []) as BackgroundPlate[]).find((candidate) => candidate.id === id);
  if (!plate) return NextResponse.json({ error: "unknown plate" }, { status: 404 });
  // The store records the repository path; resolve it under the working directory and refuse anything
  // that would escape it.
  const root = process.cwd();
  const resolved = path.resolve(root, plate.path);
  if (!resolved.startsWith(path.join(root, "media", "background-store"))) {
    return NextResponse.json({ error: "plate path outside the store" }, { status: 400 });
  }
  try {
    const bytes = await readFile(resolved);
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "content-type": resolved.endsWith(".png") ? "image/png" : "image/jpeg",
        // A plate changes only when the store is re-ingested, which is a commit.
        "cache-control": "private, max-age=3600",
      },
    });
  } catch {
    return NextResponse.json({ error: "plate file missing" }, { status: 404 });
  }
}
