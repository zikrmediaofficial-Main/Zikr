import assert from "node:assert/strict";
import {
  TRUE_PEAK_CEILING_DBFS,
  TRUE_PEAK_MEASUREMENT_MARGIN_DB,
  exceedsTruePeakCeiling,
  parseLoudnormTruePeakDbfs,
} from "../../src/features/videos/services/video-audio-peak";

// --- the reading has to be fine enough for the threshold ---

// The block loudnorm prints after measuring a file, verbatim from ffmpeg 6 on a clay film.
const MEASURED = `
[Parsed_loudnorm_0 @ 0x1] 
{
	"input_i" : "-17.68",
	"input_tp" : "-0.43",
	"input_lra" : "5.40",
	"input_thresh" : "-28.27",
	"output_i" : "-16.40",
	"output_tp" : "-1.50",
	"output_lra" : "4.90",
	"output_thresh" : "-26.99",
	"normalization_type" : "dynamic",
	"target_offset" : "0.40"
}
`;
assert.equal(parseLoudnormTruePeakDbfs(MEASURED), -0.43, "the true peak is read at two decimals, not one");
assert.equal(parseLoudnormTruePeakDbfs("no measurement here"), null, "output without a block is not a reading");

// --- the boundary, which is where the old check failed ---

assert.equal(
  exceedsTruePeakCeiling(-0.97),
  true,
  "a film measuring -0.97 dBFS is over a -1.0 ceiling even though a one-decimal meter prints -1.0",
);
assert.equal(exceedsTruePeakCeiling(-1.0), true, "a film exactly at the ceiling does not pass under it");
assert.equal(exceedsTruePeakCeiling(-1.04), true, "and neither does one inside the measurement margin");
assert.equal(exceedsTruePeakCeiling(-1.06), false, "past the margin, it passes");
assert.equal(exceedsTruePeakCeiling(-4.51), false, "a film with real headroom passes");

// --- an unreadable measurement is not a quiet file ---

assert.equal(exceedsTruePeakCeiling(null), true, "a peak that could not be read is refused, not skipped");
assert.equal(exceedsTruePeakCeiling(Number.NaN), true);

assert.equal(TRUE_PEAK_CEILING_DBFS, -1);
assert.equal(TRUE_PEAK_MEASUREMENT_MARGIN_DB > 0, true, "the margin is a real margin");

console.log("video-audio-peak: -0.97 dBFS is refused, the margin is explicit, and an unreadable peak fails closed");
