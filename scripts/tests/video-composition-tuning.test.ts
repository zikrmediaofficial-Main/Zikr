import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

import {
  hexToAss,
  parseVideoCompositionOverrides,
  parseVideoCompositionTuning,
  resolveVideoComposition,
  VIDEO_COMPOSITION_CLAMPS,
} from "../../src/features/videos/services/video-composition";
import { parseVideoTemplateConfig } from "../../src/features/videos/services/template-config";

const vertical = { width: 1080, height: 1920 };
const horizontal = { width: 1920, height: 1080 };

// 1. A template without a composition block must draw exactly what it drew before.
const untouched = resolveVideoComposition({ category: "quran", seed: "s1", ...vertical });
const withEmptyTemplate = resolveVideoComposition({
  category: "quran",
  seed: "s1",
  ...vertical,
  template: { palette: "template", fontPreset: "auto" },
});
assert.deepEqual(untouched, withEmptyTemplate, "an empty composition block must change nothing");

// 2. The operator's numbers are the numbers the profile carries.
const tuned = resolveVideoComposition({
  category: "quran",
  seed: "s1",
  ...vertical,
  template: {
    composition: {
      categories: {
        quran: {
          accentHex: "#EFD39A",
          panelHex: "#06130F",
          panelOpacity: 0.8,
          panelWidth: 0.7,
          panelHeight: 0.5,
          panelY: 0.3,
          bodyY: 0.5,
          lineChars: 24,
          linesPerPage: 2,
          titleSize: 40,
          bodySize: 70,
          contrast: 1.2,
          saturation: 1.1,
          cameraPath: "left-to-right",
          zoom: "fast",
        },
      },
    },
  },
});
assert.equal(tuned.accentHex, "#EFD39A");
assert.equal(tuned.accentAss, hexToAss("#EFD39A"), "the ASS colour must be derived from the panel hex");
assert.equal(tuned.panelOpacity, 0.8);
assert.equal(tuned.panelPixelWidth, Math.round(1080 * 0.7));
assert.equal(tuned.panelPixelHeight, Math.round(1920 * 0.5));
assert.equal(tuned.lineChars, 24);
assert.equal(tuned.linesPerPage, 2);
assert.equal(tuned.titleFontSize, 40);
assert.equal(tuned.bodyFontSize, 70);
assert.equal(tuned.contrast, 1.2);
assert.equal(tuned.saturation, 1.1);
assert.equal(tuned.cameraPath, "left-to-right");
assert.ok(tuned.zoomIncrement > untouched.zoomIncrement, "zoom fast must move the frame faster than the seeded default");

// 3. Only the addressed category changes.
const otherCategory = resolveVideoComposition({
  category: "hadith",
  seed: "s1",
  ...vertical,
  template: { composition: { categories: { quran: { bodySize: 70 } } } },
});
const hadithUntouched = resolveVideoComposition({ category: "hadith", seed: "s1", ...vertical });
assert.equal(otherCategory.bodyFontSize, hadithUntouched.bodyFontSize, "a quran override must not reach hadith");

// 4. A base block applies to every category, and a category block wins over it.
const based = resolveVideoComposition({
  category: "dua",
  seed: "s1",
  ...vertical,
  template: { composition: { base: { panelOpacity: 0.9 }, categories: { dua: { panelOpacity: 0.5 } } } },
});
assert.equal(based.panelOpacity, 0.5, "the per-category value must win over the base");

// 5. Clamps hold even when a hand-written config asks for more.
const clamped = parseVideoCompositionTuning({
  contrast: 5,
  saturation: 0.1,
  panelOpacity: 0,
  lineChars: 400,
  linesPerPage: 12,
  bodySize: 4,
  panelWidth: 0.99,
  bodyY: 0.9,
});
assert.equal(clamped?.contrast, VIDEO_COMPOSITION_CLAMPS.contrast.max);
assert.equal(clamped?.saturation, VIDEO_COMPOSITION_CLAMPS.saturation.min);
assert.equal(clamped?.panelOpacity, VIDEO_COMPOSITION_CLAMPS.panelOpacity.min);
assert.equal(clamped?.lineChars, VIDEO_COMPOSITION_CLAMPS.lineChars.max);
assert.equal(clamped?.linesPerPage, VIDEO_COMPOSITION_CLAMPS.linesPerPage.max);
assert.equal(clamped?.bodySize, VIDEO_COMPOSITION_CLAMPS.bodySize.min);
assert.equal(clamped?.panelWidth, VIDEO_COMPOSITION_CLAMPS.panelWidth.max);
assert.equal(clamped?.bodyY, VIDEO_COMPOSITION_CLAMPS.bodyY.max);

// 6. Junk is dropped rather than half-applied.
assert.equal(parseVideoCompositionTuning({ accentHex: "red" }), null);
assert.equal(parseVideoCompositionTuning({ cameraPath: "diagonal" }), null);
assert.equal(parseVideoCompositionTuning("nope"), null);
assert.equal(parseVideoCompositionOverrides({ categories: {} }), null);

// 7. A template version can carry the block, and an unreadable block fails the version.
const baseConfig = {
  assetKey: "manuscript-library",
  defaultFormat: "vertical",
  motion: "slow",
  fontPreset: "auto",
  palette: "template",
  safeArea: "standard",
  captionStyle: "classic",
  sourceCardStyle: "standard",
  audioPolicy: "allow-tts",
};
const parsedWithLook = parseVideoTemplateConfig({
  ...baseConfig,
  composition: { categories: { quran: { bodySize: 64 } } },
});
assert.equal(parsedWithLook?.composition?.categories?.quran?.bodySize, 64);
assert.equal(
  parseVideoTemplateConfig({ ...baseConfig, composition: { categories: { quran: { accentHex: "nope" } } } }),
  null,
  "a composition block that parses to nothing must reject the version instead of rendering a half-applied look",
);
assert.equal(parseVideoTemplateConfig(baseConfig)?.composition, undefined);

// 8. The same settings and the same seed still produce the same frame on a retry.
const repeat = resolveVideoComposition({
  category: "quran",
  seed: "s1",
  ...vertical,
  template: { composition: { categories: { quran: { cameraPath: "auto", zoom: "auto", panelWidth: 0.75 } } } },
});
const repeatAgain = resolveVideoComposition({
  category: "quran",
  seed: "s1",
  ...vertical,
  template: { composition: { categories: { quran: { cameraPath: "auto", zoom: "auto", panelWidth: 0.75 } } } },
});
assert.deepEqual(repeat, repeatAgain);

// 9. Horizontal renders take the horizontal sizes.
const wide = resolveVideoComposition({
  category: "quran",
  seed: "s1",
  ...horizontal,
  template: { composition: { categories: { quran: { lineChars: 60, bodySize: 50 } } } },
});
assert.equal(wide.lineChars, 60);
assert.equal(wide.bodyFontSize, 50);
assert.equal(wide.isVertical, false);

// 10. The renderer must read the override off the request itself, or the studio
// would accept numbers nothing applies.
const worker = stripComments(readFileSync(
  new URL("../../scripts/jobs/template-video-automation.ts", import.meta.url),
  "utf8",
));
assert.ok(
  worker.includes("parseVideoCompositionOverrides(request.content?.composition)"),
  "the render must parse the per-video composition block from the request",
);
assert.ok(
  worker.includes("template: compositionTemplate"),
  "the render must pass the composed template, including the per-video override, to resolveVideoComposition",
);

// 11. The saved default has to reach the render, and the request has to win over it.
const registry = stripComments(readFileSync(
  new URL("../../src/features/admin/config/settings-registry.ts", import.meta.url),
  "utf8",
));
assert.ok(
  registry.includes('key: "video_look_defaults"') && registry.includes('valueType: "specialized-config"'),
  "the look default must be a registered specialised setting, not an undocumented row",
);
const runner = stripComments(readFileSync(new URL("../../scripts/run-background-jobs.ts", import.meta.url), "utf8"));
assert.ok(runner.includes("video_look_defaults"), "the background-jobs runner must read the look default");
assert.ok(
  runner.includes("process.env.VIDEO_LOOK_DEFAULTS"),
  "the runner must hand the look default to the worker",
);
assert.ok(
  worker.includes("parseVideoCompositionOverrides(lookDefaults)"),
  "the render must parse the saved default with the same parser it uses for a per-video block",
);
assert.ok(
  worker.indexOf("requestedComposition ??") < worker.indexOf("parseVideoCompositionOverrides(lookDefaults)"),
  "a per-video block must be considered before the saved default",
);
const route = stripComments(readFileSync(
  new URL("../../src/app/api/admin/video/look-defaults/route.ts", import.meta.url),
  "utf8",
));
assert.ok(route.includes('requireAdminApi("video.manage")'), "saving a look default needs video.manage");
assert.ok(route.includes("parseVideoCompositionTuning"), "the route must validate with the renderer's parser");
assert.ok(route.includes("recordAdminAuditEvent"), "saving a look default must be audited");

console.log("Video composition tuning contract passed.");
