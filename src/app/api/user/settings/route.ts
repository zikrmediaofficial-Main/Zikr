// resource-gate: cost requests=2 bytes=12000
// one authenticated read plus one section write per call, and the settings payload is small
import { NextRequest, NextResponse } from "next/server";
import {
  getCurrentSettings,
  migrateDeviceSettings,
  saveSettingsSection,
  type SettingsSection,
} from "@/features/settings/services/user-settings";
import { requireSupabaseAuth } from "@/lib/supabase/guard";
import { readBoundedJsonBody } from "@/lib/request/bounded-json-body";

export const dynamic = "force-dynamic";

const SECTIONS: SettingsSection[] = [
  "account",
  "location",
  "prayer",
  "reminders",
  "quran",
  "zakat",
  "kids",
  "audio",
  "companion",
];

const NO_STORE = { "Cache-Control": "private, no-store" };

export async function GET() {
  const blocked = requireSupabaseAuth();
  if (blocked) return blocked;

  try {
    const settings = await getCurrentSettings();
    if (!settings) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
    }
    return NextResponse.json({ settings }, { headers: NO_STORE });
  } catch (error) {
    console.error("[api/user/settings] GET error:", error);
    return NextResponse.json({ error: "Failed to load settings" }, { status: 500, headers: NO_STORE });
  }
}

export async function PUT(request: NextRequest) {
  const blocked = requireSupabaseAuth();
  if (blocked) return blocked;

  try {
    const parsedBody = await readBoundedJsonBody(request, 32 * 1024);
    if (!parsedBody.ok) {
      return NextResponse.json(
        { error: parsedBody.error },
        { status: parsedBody.status, headers: NO_STORE },
      );
    }

    const body =
      parsedBody.value && typeof parsedBody.value === "object" && !Array.isArray(parsedBody.value)
        ? (parsedBody.value as Record<string, unknown>)
        : {};

    // First load of the hub on this account: adopt what the device already holds.
    if (Object.hasOwn(body, "device")) {
      const result = await migrateDeviceSettings(body.device);
      if (!result.ok) {
        const status = result.error === "Unauthorized" ? 401 : 400;
        return NextResponse.json({ error: result.message ?? result.error }, { status, headers: NO_STORE });
      }
      return NextResponse.json({ settings: result.settings }, { headers: NO_STORE });
    }

    const section = typeof body.section === "string" ? (body.section as SettingsSection) : null;
    if (!section || !SECTIONS.includes(section)) {
      return NextResponse.json({ error: "Unknown settings section." }, { status: 400, headers: NO_STORE });
    }

    const result = await saveSettingsSection(section, body.value);
    if (!result.ok) {
      const status = result.error === "Unauthorized" ? 401 : result.error === "Invalid" ? 400 : 500;
      return NextResponse.json(
        { error: result.message ?? result.error },
        { status, headers: NO_STORE },
      );
    }
    return NextResponse.json({ settings: result.settings }, { headers: NO_STORE });
  } catch (error) {
    console.error("[api/user/settings] PUT error:", error);
    return NextResponse.json({ error: "Failed to save settings" }, { status: 500, headers: NO_STORE });
  }
}
