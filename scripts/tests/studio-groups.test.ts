import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  STUDIO_GROUPS,
  STUDIO_LIBRARY_DOORS,
  studioPanelCounts,
} from "../../src/features/admin/video-studio/config/studio-groups";

/**
 * The dashboard states how many panels the studio has, and the studio decides how many it renders.
 * Those were two separate numbers written by hand in two files, which is exactly how a screen ends
 * up showing a count with nothing behind it. This test holds the one list, the counts derived from
 * it, and the page that renders it together.
 */

const studioPage = readFileSync(
  fileURLToPath(new URL("../../src/app/(admin)/admin/video/studio/page.tsx", import.meta.url)),
  "utf8",
);
const dashboardPage = readFileSync(
  fileURLToPath(new URL("../../src/app/(admin)/admin/video/page.tsx", import.meta.url)),
  "utf8",
);

// 1. Ids are unique across the whole studio, because ?panel= addresses them globally.
const seen = new Set<string>();
for (const group of STUDIO_GROUPS) {
  assert.ok(group.tabs.length >= 1, `group ${group.id} has no panels`);
  assert.ok(group.label.trim().length > 0 && group.hint.trim().length > 0, `group ${group.id} needs a label and a hint`);
  for (const tab of group.tabs) {
    assert.ok(!seen.has(tab.id), `duplicate panel id across groups: ${tab.id}`);
    seen.add(tab.id);
    assert.ok(tab.label.trim().length > 0, `panel ${tab.id} needs a label`);
  }
}

// 2. The counts are the list, not a number kept beside it.
const counts = studioPanelCounts();
const allTabs = STUDIO_GROUPS.flatMap((group) => group.tabs);
assert.equal(counts.total, allTabs.length, "total must be the number of declared panels");
assert.equal(
  counts.generation,
  allTabs.filter((tab) => tab.kind === "create" || tab.kind === "generator").length,
  "generation count must be the declared generation panels",
);
assert.equal(
  counts.settings,
  allTabs.filter((tab) => tab.kind === "settings").length,
  "settings count must be the declared settings panels",
);
assert.equal(counts.libraryDoors, STUDIO_LIBRARY_DOORS.length, "library door count must be the declared doors");
assert.equal(
  counts.generation + counts.settings + STUDIO_GROUPS.filter((group) => group.id === "library").flatMap((group) => group.tabs).length,
  counts.total,
  "every panel is either generation, settings or a library tab",
);

// 3. Every declared panel is actually rendered by the studio page.
const panelsStart = studioPage.indexOf("const panels: Record<string, ReactNode> = {");
assert.ok(panelsStart > 0, "the studio page must build its panels from one map");
const panelsBlock = studioPage.slice(panelsStart, studioPage.indexOf("\n  };", panelsStart));
const rendered = new Set(
  [...panelsBlock.matchAll(/^\s{4}"?([a-z][a-z-]*)"?\s*[,:]/gmu)].map((match) => match[1]),
);
for (const tab of allTabs) {
  assert.ok(rendered.has(tab.id), `the studio page declares panel ${tab.id} but never renders it`);
}
for (const id of rendered) {
  assert.ok(seen.has(id), `the studio page renders ${id}, which is not a declared panel`);
}

// 4. The dashboard asks the studio for its counts instead of typing them.
assert.match(
  dashboardPage,
  /studioPanelCounts\(\)/u,
  "the dashboard must derive the studio's panel counts",
);
assert.doesNotMatch(
  dashboardPage,
  /[٠-٩0-9]+\s*لوحات/u,
  "the dashboard must not type a panel count of its own",
);

console.log(
  `studio-groups: ${counts.total} panels in ${STUDIO_GROUPS.length} groups, ${counts.libraryDoors} library doors, counts derived and rendered`,
);
