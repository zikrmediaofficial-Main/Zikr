"use client";

import { useEffect, useRef } from "react";
import type { Session } from "@supabase/supabase-js";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { hasSupabaseAuthCookie } from "@/lib/supabase/has-auth-cookie";
import type { SettingsDocument } from "@/features/settings/services/settings-document";
import {
  mirrorSettingsToDevice,
  readDeviceSettings,
  readSettingsOwner,
  rememberSettingsOwner,
} from "@/features/settings/services/device-mirror";

/**
 * Pulls the account's settings once per page load and mirrors them into the
 * device keys the rest of the site reads.
 *
 * This is what makes a setting changed on one phone appear on another without
 * the reader opening the settings page. On an account that has never been
 * migrated, the values already on this device are offered up once, and only
 * where the account has nothing yet.
 */
export function SettingsSync() {
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    let cancelled = false;

    const run = async (session: Session | null) => {
      if (cancelled || !session?.user) return;
      // A visitor with no session cookie has nothing for this endpoint to return. Asking anyway
      // costs a Worker invocation and answers 401: on 2026-12-19 a fifth of that route's traffic
      // was exactly this. The check is the same one the header uses, and it runs before the
      // Supabase client is even created.
      if (!hasSupabaseAuthCookie()) return;
      const userId = session.user.id;
      try {
        const response = await fetch("/api/user/settings", {
          cache: "no-store",
          credentials: "include",
          headers: { Accept: "application/json" },
        });
        if (!response.ok) return;
        const payload = (await response.json().catch(() => null)) as
          | { settings?: SettingsDocument }
          | null;
        if (cancelled || !payload?.settings) return;

        const previousOwner = readSettingsOwner();
        const sameDeviceOwner = previousOwner === null || previousOwner === userId;

        // The keys on this device may belong to another account that signed in
        // here earlier. That account's values are never offered to this one.
        if (payload.settings.meta.deviceMigratedAt === null && sameDeviceOwner) {
          const device = readDeviceSettings(userId);
          const migrated = await fetch("/api/user/settings", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({ device }),
          });
          const migratedPayload = (await migrated.json().catch(() => null)) as
            | { settings?: SettingsDocument }
            | null;
          if (cancelled) return;
          if (migrated.ok && migratedPayload?.settings) {
            mirrorSettingsToDevice(migratedPayload.settings, userId);
            rememberSettingsOwner(userId);
            return;
          }
        }

        mirrorSettingsToDevice(payload.settings, userId);
        rememberSettingsOwner(userId);
      } catch {
        // A signed-out or offline visit keeps the device values it already has.
      }
    };

    void (async () => {
      try {
        const supabase = createBrowserSupabaseClient();
        const { data } = await supabase.auth.getSession();
        await run(data.session ?? null);
      } catch {
        // Supabase unavailable: nothing to sync, the device keeps working.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  return null;
}
