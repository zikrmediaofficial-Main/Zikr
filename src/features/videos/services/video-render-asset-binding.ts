/**
 * Keeps the visual asset a finished render records in step with the background
 * that was actually drawn.
 *
 * The publish gate checks rights on every asset a request names, including the
 * template pin (`templateAssetKey` plus `templateConfigSnapshot`). A request can
 * carry a pin the renderer never used: the storyboard path picks its own scenes,
 * and a theme or audience override replaces the pinned config. Leaving that pin
 * in place makes the gate review the wrong asset and blocks a finished video
 * that never showed it (quran request 99fce204, 2026-12-02: pinned
 * `midnight-skyline`, rendered frames averaged 61 brightness).
 *
 * The render therefore records the asset it actually drew, and clears the pin
 * fields when they no longer describe the output. Nothing here changes which
 * assets are allowed: the gate still reviews the asset that shipped.
 */
export type RenderAssetBinding = {
  /** Asset key to persist on the request, or null to leave the stored value alone. */
  templateAssetKey: string | null;
  /** True when the stored pin describes a different asset than the one rendered. */
  dropStalePin: boolean;
};

export function resolveRenderAssetBinding(input: {
  renderedAssetKey: string | null | undefined;
  pinnedAssetKey: string | null | undefined;
}): RenderAssetBinding {
  const rendered = typeof input.renderedAssetKey === "string" ? input.renderedAssetKey.trim() : "";
  const pinned = typeof input.pinnedAssetKey === "string" ? input.pinnedAssetKey.trim() : "";
  if (!rendered) {
    return { templateAssetKey: pinned || null, dropStalePin: false };
  }
  return {
    templateAssetKey: rendered,
    dropStalePin: Boolean(pinned) && pinned !== rendered,
  };
}

/**
 * Reads the template key out of a background asset path such as
 * `public/video/templates/midnight-skyline.svg` or
 * `public/video/templates/kids/library.svg`.
 */
export function renderAssetKeyFromTemplatePath(assetPath: string): string | null {
  const match = /\/templates\/(?:[a-z0-9-]+\/)?([a-z0-9][a-z0-9-]*)\.svg$/u.exec(assetPath.trim());
  return match ? match[1] : null;
}

/**
 * Forces the request-level visual fields to describe the render that actually
 * shipped, immediately before the finished request is persisted.
 *
 * `bindTemplateVersion` writes the pinned template's asset key at the top level
 * of content before the render starts. A storyboard render picks its own scenes,
 * so that pin can name a background the video never showed, and the publication
 * gate then reviews the wrong asset (quran 99fce204 and d1ea1619, 2026-12-02:
 * the finished videos drew manuscript-library, geometric, marble and
 * olive-branch while the request still said midnight-skyline and old-city).
 */
export function bindRenderAssetsToContent(
  content: Record<string, unknown> | null | undefined,
): Record<string, unknown> {
  const base = content && typeof content === "object" ? content : {};
  const render = base.render && typeof base.render === "object" ? (base.render as Record<string, unknown>) : null;
  const storyboard = render?.storyboard && typeof render.storyboard === "object"
    ? (render.storyboard as Record<string, unknown>)
    : null;
  const scenes = Array.isArray(storyboard?.scenes) ? storyboard.scenes : [];
  const sceneKeys: string[] = [];
  for (const scene of scenes) {
    const key = scene && typeof scene === "object" ? (scene as Record<string, unknown>).assetKey : null;
    if (typeof key === "string" && key.trim()) sceneKeys.push(key.trim());
  }
  const renderPin = typeof render?.templateAssetKey === "string" && render.templateAssetKey.trim()
    ? render.templateAssetKey.trim()
    : null;
  const shippedAsset = sceneKeys[0] ?? renderPin;
  if (!shippedAsset) return base;
  const pinned = typeof base.templateAssetKey === "string" ? base.templateAssetKey.trim() : "";
  const next: Record<string, unknown> = { ...base, templateAssetKey: shippedAsset };
  if (sceneKeys.length > 0) next.visualAssetKeys = [...new Set(sceneKeys)];
  if (pinned && pinned !== shippedAsset) {
    next.templateConfigSnapshot = null;
    next.templateBindingMode = null;
  }
  return next;
}
