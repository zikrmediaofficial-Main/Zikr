/**
 * Measured brightness of every Template Studio background, used to keep
 * automated videos out of the near-black band that the P08 visual QA rejects.
 *
 * Values are the mean luminance (0-255) of each `public/video/templates/<key>.svg`
 * rendered at 1080x1920 and downscaled to 16x16 grayscale — the same reduction
 * the P08 frame sampler uses. Measured 2026-12-01 on the repository SVGs.
 *
 * Why this exists: the renderer lays captions over the background, which pulls
 * the frame down to roughly a third of the asset brightness, and the P08 sampler
 * pads a 9:16 frame into a 16x16 grid, which removes another ~44%. A background
 * measured below ~50 therefore renders under the near-black threshold (mean <= 8)
 * and the render is refused. Two automated videos failed that way on 2026-12-01
 * (hadith 7f1ac35e, quran 085db53e) because the storyboard filled three of four
 * scenes with backgrounds in that band.
 */
export const VIDEO_ASSET_MEAN_BRIGHTNESS: Readonly<Record<string, number>> = {
  night: 30.8,
  "midnight-skyline": 33.2,
  "moonlit-sea": 39.4,
  "lantern-glow": 43.1,
  gold: 45.8,
  rose: 46.3,
  calm: 46.5,
  "satin-night": 46.6,
  starfield: 48.8,
  cinematic: 49.4,
  emerald: 49.8,
  "andalusian-arch": 51.4,
  layl: 52.1,
  "mosaic-blue": 53.3,
  "geometric-mosaic": 56.1,
  "manuscript-library": 62.4,
  "old-city": 62.7,
  "minimal-studio": 68.5,
  geometric: 68.7,
  "olive-branch": 73.9,
  "rainy-window": 74.5,
  "kids-robotics": 75.9,
  library: 76.4,
  "kids-jungle": 77.1,
  "desert-rose": 78.2,
  "kids-space": 82.8,
  "coastal-blue": 86.6,
  botanical: 88.4,
  "sunlit-arch": 88.6,
  dawn: 88.9,
  "mountain-dawn": 90.8,
  "olive-grove": 91.8,
  heritage: 93.0,
  "kids-animals": 93.2,
  "oasis-dawn": 95.1,
  "desert-caravan": 95.9,
  marble: 96.5,
  "desert-dusk": 97.1,
  "kids-forest": 97.6,
  "kids-ocean": 106.2,
  "kids-weather": 115.2,
  "kids-classroom": 126.7,
  "watercolor-sky": 129.2,
  "kids-adventure": 133.4,
  "kids-playground": 143.5,
  "minimal-cream": 174.6,
  "kids-nature": 180.2,
  "kids-garden": 191.9,
  paper: 194.5,
  "kids-neighborhood": 212.8,
  "kids-workshop": 218.4,
};

/**
 * Backgrounds that render in the near-black band. Automated selection never
 * pins one, and automated storyboards never fill a scene with one; an explicit
 * operator pin is still honoured for the opening scene.
 */
export const NEAR_BLACK_ASSET_MAX_BRIGHTNESS = 50;

export function videoAssetMeanBrightness(assetKey: string): number | null {
  const value = VIDEO_ASSET_MEAN_BRIGHTNESS[assetKey];
  return typeof value === "number" ? value : null;
}

export function isNearBlackVideoAsset(assetKey: string): boolean {
  const brightness = videoAssetMeanBrightness(assetKey);
  return brightness !== null && brightness < NEAR_BLACK_ASSET_MAX_BRIGHTNESS;
}
