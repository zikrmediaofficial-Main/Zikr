/**
 * Types for the .mjs proof helper, so the test that imports it type-checks.
 *
 * The implementation stays plain JavaScript because it is run directly with node; only the shapes the
 * test uses are declared here.
 */
export const W: number;
export const H: number;
export function filmFilter(input: { assPath: string; fontsDir: string }): string;
export function renderArgs(input: {
  plate: string;
  audioPath: string;
  assPath: string;
  fontsDir: string;
  outPath: string;
  seconds: number;
}): string[];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function scoreFrames(frames: any): any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function measure(path: string, frameCount?: number): any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function captionBox(framePath: string, threshold?: number): any;
