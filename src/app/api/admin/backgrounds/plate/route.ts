import { readFile } from "node:fs/promises";
import path from "node:path";

import { NextResponse } from "next/server";

import { requireAdminPermissionApi } from "@/features/admin/services/admin";
import store from "@/features/videos/data/background-store.json";
import type { BackgroundPlate } from "@/features/videos/services/background-store";

/**
 * One plate's picture, for the studio's library.
 *
 * The plates live in media/background-store/plates, which is not public: they are render inputs, not site
 * assets. So the admin serves them itself, by id from the store rather than by path from the request - a
 * route that took a path would read any file the process can read.
 *
 * Two sizes, and the small one is the default. A plate is 521 to 542 KB and a grid of them is a 60 MB page,
 * so the route serves the committed 320 px thumbnail (about 8 KB, measured) unless the caller asks for the
 * full plate with `size=full`. The size that was served is stated in `x-plate-size`, so a full-size load
 * that nobody meant is visible in a response rather than in a bill.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const THUMB_DIR = ["media", "background-store", "thumbs"];

export async function GET(request: Request) {
  const access = await requireAdminPermissionApi("video.read");
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  const params = new URL(request.url).searchParams;
  const id = params.get("id") ?? "";
  const wantsFull = params.get("size") === "full";
  const plate = ((store.plates ?? []) as BackgroundPlate[]).find((candidate) => candidate.id === id);
  if (!plate) return NextResponse.json({ error: "unknown plate" }, { status: 404 });
  const root = process.cwd();
  const fullPath = path.resolve(root, plate.path);
  if (!fullPath.startsWith(path.join(root, "media", "background-store"))) {
    return NextResponse.json({ error: "plate path outside the store" }, { status: 400 });
  }
  const thumbPath = path.join(root, ...THUMB_DIR, path.basename(fullPath).replace(/\.(jpe?g|png)$/i, ".jpg"));
  const servePath = wantsFull ? fullPath : thumbPath;
  try {
    const bytes = await readFile(servePath);
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "content-type": servePath.endsWith(".png") ? "image/png" : "image/jpeg",
        // A plate and its thumbnail change only when the store is re-ingested, which is a commit.
        "cache-control": "private, max-age=3600",
        "x-plate-size": wantsFull ? "full" : "thumb",
        "x-plate-bytes": String(bytes.byteLength),
      },
    });
  } catch {
    // A thumbnail that is missing is not a reason to send 500 KB: the caller asked for the small one, and
    // a full plate under a thumbnail's name would be the cost this route exists to avoid.
    return NextResponse.json(
      { error: "plate thumbnail missing", hint: "run node scripts/background-store/make-thumbs.mjs" },
      { status: 404 },
    );
  }
}
