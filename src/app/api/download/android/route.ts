import { NextResponse } from "next/server";
import {
  findApkAsset,
  getSignedGitHubAssetUrl,
} from "@/features/releases/services/github-android-release";
import { getSelectedAndroidReleaseWithFallback } from "@/features/releases/services/android-release-cache";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  try {
    const release = await getSelectedAndroidReleaseWithFallback();
    const tag = release?.tag_name?.trim();
    const apk = findApkAsset(release);

    if (!tag || !apk?.name || !apk.id) {
      return NextResponse.json(
        { error: "تعذر العثور على APK صالح للإصدار المحدد حاليًا." },
        {
          status: 503,
          headers: {
            "Cache-Control": "no-store, no-cache, must-revalidate",
            Pragma: "no-cache",
          },
        }
      );
    }

    const signedUrl = await getSignedGitHubAssetUrl(apk.id, apk.browser_download_url);
    if (!signedUrl) {
      return NextResponse.json(
        { error: "تعذر إنشاء رابط تنزيل آمن للـAPK حاليًا." },
        {
          status: 503,
          headers: {
            "Cache-Control": "no-store, no-cache, must-revalidate",
            Pragma: "no-cache",
          },
        }
      );
    }

    return NextResponse.redirect(signedUrl, {
      status: 302,
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
        Pragma: "no-cache",
      },
    });
  } catch (error) {
    console.error("[android-download] release lookup failed:", error);
    return NextResponse.json(
      { error: "تعذر الوصول إلى إصدار تطبيق Android حاليًا." },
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
