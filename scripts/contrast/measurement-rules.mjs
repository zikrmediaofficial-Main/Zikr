/**
 * What gets measured, and with what floor. The instrument, in the repository.
 *
 * The capture harness drives a browser and cannot live here, but the decisions it makes about a page
 * are not harness details: which elements are measured, which are excluded, and what counts as a pass.
 * Those live in this file, with a version, so a contrast number can be traced to the code that produced
 * it and a change to an exclusion rule shows up as a diff rather than as a quiet difference between two
 * runs.
 *
 * Version 1. The history that matters: before this, the collector skipped every element whose computed
 * opacity was below 0.9, which silently excluded every disabled control, and the check reported the
 * result as "all elements at or above 4.5:1". Version 1 measures disabled controls and reports them as
 * their own set against their own floor. Any number produced before version 1 covers enabled elements
 * only.
 *
 * Version 3. The navigation shell is excluded by a `data-admin-nav` marker instead of by element type.
 * Excluding every `<aside>` silently skipped real screen content, which two admin screens keep there.
 *
 * Version 2. A capture taken with a modal open measures the modal. The backdrop dims everything behind
 * it, so those elements' pixels are no longer their own colours and measuring them reports failures that
 * exist only in the capture. Boxes inside an open dialog are marked `inDialog`; when any exist, the check
 * measures those and says how many it left behind.
 */

/** Bump when the rule changes in a way that changes what a number means. */
export const MEASUREMENT_RULES_VERSION = "3";

/** Enabled text must reach this ratio. WCAG 1.4.3 AA for normal-size text. */
export const AA_FLOOR = 4.5;

/**
 * A disabled control must still be visible as a control. WCAG 1.4.3 exempts inactive components from
 * the AA requirement, so this is not a conformance floor; it is the floor below which the control stops
 * reading as something a person could reach if they had the permission, which is a discoverability
 * defect rather than a contrast one.
 */
export const DISABLED_FLOOR = 3;

/** Below this computed opacity an enabled element is treated as not rendered. Disabled controls are exempt. */
export const MIN_ENABLED_OPACITY = 0.9;

/** A box list longer than this is truncated; the cap is reported so a truncated list is not read as the page. */
export const MAX_BOXES = 80;

/** Longer text than this is a paragraph, not a label, and its box is not a reliable measurement unit. */
export const MAX_TEXT_LENGTH = 120;

/** The element types measured as text. Containers are skipped so a box is one piece of text, not a subtree. */
export const TEXT_ELEMENT_SELECTOR = "h1,h2,h3,h4,p,a,button,span,td,th,label,li,dt,dd,strong,em";

/** An element is a container, not a leaf, when it holds one of these. */
export const CONTAINER_SELECTOR = "h1,h2,h3,h4,p,span,a,button,td,th,label,li";

/**
 * Runs in the page. Self-contained on purpose: it is stringified and evaluated by the capture harness,
 * so it cannot close over anything here.
 */
export function collectTextBoxes() {
  const TEXT_SELECTOR = "h1,h2,h3,h4,p,a,button,span,td,th,label,li,dt,dd,strong,em";
  const CONTAINER = "h1,h2,h3,h4,p,span,a,button,td,th,label,li";
  const MIN_OPACITY = 0.9;
  const MAX_BOXES = 80;
  const MAX_TEXT = 120;

  const out = [];
  const seen = new Set();
  const root = document.querySelector("main") || document.body;
  for (const el of root.querySelectorAll(TEXT_SELECTOR)) {
    // The navigation shell is excluded by its own marker, not by its element type. Excluding every
    // <aside> skipped real screen content: the OMNIS pages screen keeps its list and its create form in
    // one, so those elements were never measured while the report said the page was clean. What is
    // excluded now is the admin navigation, which is chrome around every screen rather than part of any.
    if (el.closest("[data-admin-nav]")) continue;
    const text = (el.innerText || "").trim().replace(/\s+/g, " ");
    if (!text || text.length > MAX_TEXT) continue;
    if (el.querySelector(CONTAINER)) continue;
    const cs = getComputedStyle(el);
    // A disabled control is measured, not skipped: the enabled-only opacity rule used to drop every
    // disabled button from the report. The flag travels with the box so the check can measure it
    // against the disabled floor and report it as its own set.
    const disabled =
      el.disabled === true ||
      el.getAttribute("aria-disabled") === "true" ||
      (el.closest("button,input,select,textarea")?.disabled ?? false);
    if (cs.visibility === "hidden" || cs.display === "none") continue;
    if (!disabled && Number(cs.opacity) < MIN_OPACITY) continue;
    const r = el.getBoundingClientRect();
    const box = {
      label: el.tagName.toLowerCase() + "." + String(el.className || "").split(/\s+/).slice(0, 2).join("."),
      text,
      x: Math.round(r.x),
      y: Math.round(r.y),
      w: Math.round(r.width),
      h: Math.round(r.height),
      ...(disabled ? { disabled: true } : {}),
      ...(el.closest("dialog[open]") ? { inDialog: true } : {}),
    };
    if (box.w < 12 || box.h < 10) continue;
    if (box.x < 0 || box.y < 0 || box.x + box.w > innerWidth || box.y + box.h > innerHeight) continue;
    const key = box.x + ":" + box.y + ":" + box.text;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(box);
  }
  const main = document.querySelector("main") || document.body;
  return {
    innerWidth,
    innerHeight,
    scrollWidth: document.documentElement.scrollWidth,
    title: document.title,
    bodyText: (document.body.innerText || "").slice(0, 400),
    mainText: (main.innerText || "").trim().slice(0, 400),
    renderError: document.body.getAttribute("data-render-error"),
    unfixtured: window.__unfixtured ?? [],
    boxes: out.slice(0, MAX_BOXES),
  };
}

/** The in-page expression the harness evaluates. */
export const COLLECT_TEXT_BOXES_SOURCE = `(${collectTextBoxes.toString()})()`;
