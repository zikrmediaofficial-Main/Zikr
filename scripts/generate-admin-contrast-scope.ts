import { readFileSync, writeFileSync } from "node:fs";
import { ADMIN_NAVIGATION } from "../src/features/admin/config/navigation";

// A screen counts as measured only when scripts/contrast-admin-baseline.json holds
// measured entries for it; the scope cannot claim a capture the baseline does not have.
const baseline = JSON.parse(readFileSync("scripts/contrast-admin-baseline.json", "utf8")) as {
  pages: Record<string, unknown[]>;
  belowFloor?: Record<string, unknown[]>;
  widths?: number[];
};

// The widths every screen is captured at. 1280 is the panel on a laptop, 390 the phone
// breakpoint, and a screen is only counted as measured at a width it was actually captured at.
const CAPTURE_WIDTHS = [1280, 390];

// A route that has no capture says why, so "uncaptured" is a fact rather than a gap.
const UNCAPTURED_REASONS: Record<string, string> = {
  "/admin/video/studio": "client-only page: it paints after its own data loads, so a static capture reads an empty shell. Owned by the studio lane.",
  "/admin/site-audio": "client-only page: it paints after its own data loads, so a static capture reads an empty shell.",
  "/admin/omnis/project": "client-only explorer: it paints after its own data loads, so a static capture reads an empty shell.",
  // The four below are not client-only. They render server-side and a capture would read them, but
  // no signed-in capture of them exists in the baseline: three were listed for the sweep and never
  // measured, and /admin/video/quality was created on 2026-12-21. They are recorded as a known gap
  // rather than left as "uncaptured", because "uncaptured" with no reason reads as neither a pass
  // nor a failure and that is how a screen goes unmeasured for weeks.
  "/admin/video/library": "listed for the sweep, no signed-in capture in the baseline yet.",
  "/admin/video/quality": "created 2026-12-21 by the video quality slice; no signed-in capture exists yet.",
  "/admin/video/control-centre": "listed for the sweep, no signed-in capture in the baseline yet.",
  "/admin/video/types": "created 2026-12-22 by the video types slice; it renders server-side, but no signed-in capture exists yet.",
  "/admin/seerah": "created 2026-12-21 by the admin restructure; it was never added to scripts/contrast-admin-pages.json until now, so no capture could have measured it.",
  // Four screens that existed without a registry entry until the navigation phase on 2027-01-01.
  // They render server-side; no signed-in capture of any of them exists in the baseline yet.
  "/admin/omnis": "registered on 2027-01-01 by the navigation phase; no signed-in capture exists yet.",
  "/admin/omnis/agents": "registered on 2027-01-01 by the navigation phase; no signed-in capture exists yet.",
  "/admin/omnis/code": "registered on 2027-01-01 by the navigation phase; no signed-in capture exists yet.",
  "/admin/omnis/database": "registered on 2027-01-01 by the navigation phase; no signed-in capture exists yet.",
};

// The contrast sweep measures anonymous pages only, so no admin screen has ever been in
// its scope. This file is the scope: every admin route the panel can show, with whether a
// signed-in screenshot has been measured yet. A screen cannot be quietly left out, and a
// screen marked captured must appear in the baseline.
const routes = ADMIN_NAVIGATION.flatMap((group) =>
  group.items.map((item) => ({
    href: item.href,
    section: group.label,
    label: item.label,
    theme: "light" as const,
    captured: (baseline.pages[item.href]?.length ?? 0) > 0,
    state: (baseline.belowFloor?.[item.href]?.length ?? 0) > 0
      ? ("measured-with-failures" as const)
      : (baseline.pages[item.href]?.length ?? 0) > 0
        ? ("measured" as const)
        : ("uncaptured" as const),
    ...((baseline.pages[item.href]?.length ?? 0) > 0 || !UNCAPTURED_REASONS[item.href] ? {} : { reason: UNCAPTURED_REASONS[item.href] }),
    plannedWidths: CAPTURE_WIDTHS,
    measuredWidths: baseline.widths ?? [],
  })),
);

// Fail closed. A route with no capture and no reason is the shape that let nineteen English routes
// sit unmeasured this morning: neither a pass nor a failure, so nothing ever asked again.
const unreasoned = routes.filter((route) => !route.captured && !UNCAPTURED_REASONS[route.href]);
if (unreasoned.length > 0) {
  console.error(
    "These admin screens have no capture and no recorded reason, so the scope cannot say why they are unmeasured:\n  " +
      unreasoned.map((route) => route.href).join("\n  "),
  );
  process.exit(1);
}

const scope = {
  theme: "light",
  note:
    "The admin has one theme, not two: globals.css declares color-scheme: light, .admin-surface paints on --paper-sunk, there is no prefers-color-scheme rule and no data-theme attribute under src, and the admin chrome has no theme control. Every admin route answers the login page to an anonymous visitor, so contrast-sweep.mjs cannot reach them; scripts/contrast-admin-capture.mjs measures a screenshot plus the boxes the page reported, taken either from a signed-in capture of the deployed panel or from the branch's own rendering with the service layer fixtured. A route with no capture is listed here as uncaptured with the reason, never omitted.",
  measured: routes.filter((route) => route.captured).length,
  routes,
};

writeFileSync("scripts/contrast-admin-scope.json", JSON.stringify(scope, null, 2) + "\n");
console.log(`scope: ${routes.length} admin screens, ${routes.filter((route) => route.captured).length} measured`);
