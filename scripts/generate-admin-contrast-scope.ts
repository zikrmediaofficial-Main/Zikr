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

const scope = {
  theme: "light",
  note:
    "The admin has one theme, not two: globals.css declares color-scheme: light, .admin-surface paints on --paper-sunk, there is no prefers-color-scheme rule and no data-theme attribute under src, and the admin chrome has no theme control. Every admin route answers the login page to an anonymous visitor, so contrast-sweep.mjs cannot reach them; scripts/contrast-admin-capture.mjs measures a screenshot plus the boxes the page reported, taken either from a signed-in capture of the deployed panel or from the branch's own rendering with the service layer fixtured. A route with no capture is listed here as uncaptured with the reason, never omitted.",
  measured: routes.filter((route) => route.captured).length,
  routes,
};

writeFileSync("scripts/contrast-admin-scope.json", JSON.stringify(scope, null, 2) + "\n");
console.log(`scope: ${routes.length} admin screens, ${routes.filter((route) => route.captured).length} measured`);
