/**
 * The ceiling a delivered film's audio is measured against, and the reading that decides it.
 *
 * The render asks loudnorm for -1.5 dBTP, the delivered file is what matters, and the check that
 * compared the two read ebur128's summary - which prints ONE decimal. So a file measuring -0.97
 * dBFS printed "-1.0", and "-1.0 > -1" is false, so it passed a ceiling it was 0.03 dB over. A
 * check whose threshold sits inside its own measurement resolution is not a check.
 *
 * Two corrections. Measure at the precision the threshold needs (loudnorm's JSON summary reports
 * true peak to two decimals), and compare with an explicit margin instead of at the boundary, so a
 * reading that lands within the measurement's own error is refused rather than passed. A film at
 * -1.06 dBFS passes; a film at -1.04 does not; a measurement that cannot be read does not pass
 * either, because an unreadable number is not a quiet one.
 */

/** The one true-peak ceiling for delivered films, in dBFS. */
export const TRUE_PEAK_CEILING_DBFS = -1;

/**
 * How far under the ceiling a reading must land to pass. It covers the meter's own resolution, so
 * nothing within a twentieth of a decibel of the limit is reported as compliant.
 */
export const TRUE_PEAK_MEASUREMENT_MARGIN_DB = 0.05;

/** The true peak loudnorm reports for the file it was given, at two decimals, or null. */
export function parseLoudnormTruePeakDbfs(output: string): number | null {
  const start = output.lastIndexOf("{");
  const end = output.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(output.slice(start, end + 1)) as { input_tp?: unknown };
    const value = Number(parsed.input_tp);
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

/** Whether a measured true peak is over the ceiling. Unreadable fails closed. */
export function exceedsTruePeakCeiling(truePeakDbfs: number | null): boolean {
  if (truePeakDbfs === null || !Number.isFinite(truePeakDbfs)) return true;
  return truePeakDbfs > TRUE_PEAK_CEILING_DBFS - TRUE_PEAK_MEASUREMENT_MARGIN_DB;
}
