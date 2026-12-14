import { NextResponse } from "next/server";
import {
  findApkAsset,
  findAabAsset,
} from "@/features/releases/services/github-android-release";
import { getSelectedAndroidReleaseWithFallback } from "@/features/releases/services/android-release-cache";

const RELEASE_DOWNLOAD_ENDPOINT = "/api/download/android";
const RELEASE_DOWNLOAD_BASE =
  "https://github.com/zikrmediaofficial-Main/Zikr/releases/download";

export const revalidate = 0;
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const release = await getSelectedAndroidReleaseWithFallback();
    if (!release) {
      return NextResponse.json(
        { error: "لا يوجد إصدار Android متاح حاليًا." },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }

    const tag = release.tag_name?.trim();
    const apk = findApkAsset(release);
    const aab = findAabAsset(release);
    const checksums = release.assets?.find(
      asset => asset.name?.toLowerCase() === "sha256sums",
    );

    if (!tag || !apk?.name) {
      return NextResponse.json(
        { error: "لا يوجد APK منشور في أحدث إصدار حاليًا." },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      {
        version: tag.replace(/^v/i, ""),
        tag,
        apkUrl: RELEASE_DOWNLOAD_ENDPOINT,
        aabUrl: "/api/download/android/aab",
        aabName: aab?.name ?? null,
        sha256Url: checksums
          ? `${RELEASE_DOWNLOAD_BASE}/${encodeURIComponent(tag)}/${encodeURIComponent(checksums.name ?? "SHA256SUMS")}`
          : null,
        releaseUrl:
          release.html_url ??
          `${RELEASE_DOWNLOAD_BASE}/${encodeURIComponent(tag)}/${encodeURIComponent(apk.name)}`,
        publishedAt: release.published_at ?? null,
        name: release.name ?? `ZIKR Android ${tag}`,
      },
      {
        headers: {
          "Cache-Control": "private, no-store, no-cache, must-revalidate",
          Pragma: "no-cache",
        },
      }
    );
  } catch (error) {
    console.error("[app-version] release lookup failed:", error);
    return NextResponse.json(
      { error: "تعذر التحقق من أحدث إصدار حاليًا." },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
          Pragma: "no-cache",
        },
      }
    );
  }
}

export function HEAD() {
  return new NextResponse(null, { status: 204 });
}
