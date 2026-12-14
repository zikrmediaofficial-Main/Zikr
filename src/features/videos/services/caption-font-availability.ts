import { existsSync } from "node:fs";
import path from "node:path";

/**
 * The caption families the renderer can ask libass for, and the file each one
 * needs in the fonts directory the ffmpeg subtitles filter is pointed at.
 *
 * libass resolves a style's font family inside `fontsdir` first and then falls
 * back to the machine's fontconfig. On a container with no Arabic font the
 * fallback draws the notdef box for every letter, and the render still
 * succeeds: three published videos shipped with box glyphs instead of Arabic
 * for exactly that reason. So the families are enumerated here, and a render
 * that asks for one the directory does not have fails instead of falling back.
 */
export const CAPTION_FONT_FILES = {
  // Amiri is the Quran caption face. It was chosen on 2026-12-14 after Noto Naskh Arabic was measured
  // laying combining marks out on their own advances under libass: the letters shaped, the harakat in a
  // detached row above them. Amiri attaches them, and it is a face drawn for Arabic scripture.
  "Amiri": "Amiri-Regular.ttf",
  "Noto Naskh Arabic": "NotoNaskhArabic-Regular.ttf",
  "Noto Sans Arabic": "NotoSansArabic-Regular.ttf",
} as const;

export type CaptionFontFamily = keyof typeof CAPTION_FONT_FILES;

export function captionFontFileFor(family: string): string | null {
  return Object.prototype.hasOwnProperty.call(CAPTION_FONT_FILES, family)
    ? CAPTION_FONT_FILES[family as CaptionFontFamily]
    : null;
}

/**
 * Path of the vendored file a caption family needs, or a throw explaining what
 * is missing. `exists` is injectable so the contract can be tested without a
 * filesystem.
 */
export function assertCaptionFontAvailable(
  family: string,
  fontDir: string,
  exists: (candidate: string) => boolean = existsSync,
): string {
  const file = captionFontFileFor(family);
  if (!file) {
    throw new Error(
      "caption font \"" + family + "\" is not a family the renderer vendors; " +
        "add it to CAPTION_FONT_FILES and public/fonts, or use one of: " +
        Object.keys(CAPTION_FONT_FILES).join(", "),
    );
  }
  const candidate = path.join(fontDir, file);
  if (!exists(candidate)) {
    throw new Error(
      "caption font \"" + family + "\" needs " + file + " in " + fontDir +
        ", and it is not there. Rendering anyway would let libass fall back to a " +
        "font with no Arabic glyphs and burn notdef boxes into the video.",
    );
  }
  return candidate;
}
