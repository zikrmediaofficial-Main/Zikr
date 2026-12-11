/**
 * Measures how long an MP3 recitation actually is, without ffmpeg.
 *
 * The thirty-second floor has to be decided before a render starts, and the only honest
 * measure is the recitation itself: the ayah files are plain MP3s on the verse CDN, so the
 * frames carry the duration. Walking the frames is accurate for constant and variable
 * bitrate alike, which a byte-count divided by bitrate is not.
 */

const BITRATES_V1_L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const BITRATES_V2_L3 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
const SAMPLE_RATES = {
  1: [44100, 48000, 32000], // MPEG 1
  2: [22050, 24000, 16000], // MPEG 2
  25: [11025, 12000, 8000], // MPEG 2.5
} as const;

/** Skips an ID3v2 tag at the start of the file, if there is one. */
function id3v2Length(bytes: Uint8Array): number {
  if (bytes.length < 10) return 0;
  if (bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) return 0; // "ID3"
  const size =
    ((bytes[6] & 0x7f) << 21) | ((bytes[7] & 0x7f) << 14) | ((bytes[8] & 0x7f) << 7) | (bytes[9] & 0x7f);
  const footer = (bytes[5] & 0x10) !== 0 ? 10 : 0;
  return 10 + size + footer;
}

export type Mp3Frame = {
  offset: number;
  version: 1 | 2 | 25;
  bitrateKbps: number;
  sampleRate: number;
  samplesPerFrame: number;
  length: number;
};

/** Reads the frame that starts at `offset`, or null when those bytes are not a frame header. */
export function readMp3Frame(bytes: Uint8Array, offset: number): Mp3Frame | null {
  if (offset + 4 > bytes.length) return null;
  const b0 = bytes[offset];
  const b1 = bytes[offset + 1];
  const b2 = bytes[offset + 2];
  if (b0 !== 0xff || (b1 & 0xe0) !== 0xe0) return null;
  const versionBits = (b1 >> 3) & 0x03;
  const layerBits = (b1 >> 1) & 0x03;
  if (layerBits !== 0x01) return null; // Layer III only: this is what the verse CDN serves
  const version: 1 | 2 | 25 = versionBits === 0x03 ? 1 : versionBits === 0x02 ? 2 : versionBits === 0x00 ? 25 : 1;
  if (versionBits === 0x01) return null; // reserved
  const bitrateIndex = (b2 >> 4) & 0x0f;
  const sampleRateIndex = (b2 >> 2) & 0x03;
  if (bitrateIndex === 0 || bitrateIndex === 0x0f || sampleRateIndex === 0x03) return null;
  const bitrateKbps = (version === 1 ? BITRATES_V1_L3 : BITRATES_V2_L3)[bitrateIndex];
  const sampleRate = SAMPLE_RATES[version][sampleRateIndex];
  if (!bitrateKbps || !sampleRate) return null;
  const padding = (b2 >> 1) & 0x01;
  const samplesPerFrame = version === 1 ? 1152 : 576;
  const length =
    Math.floor(((samplesPerFrame / 8) * bitrateKbps * 1000) / sampleRate) + padding;
  if (length < 24) return null;
  return { offset, version, bitrateKbps, sampleRate, samplesPerFrame, length };
}

/**
 * Walks every frame and returns the recitation length in seconds. Resynchronises over junk
 * rather than giving up, because a stray tag between frames is not a reason to report zero.
 * Returns null when no frame could be read at all: an unmeasured recitation is not a zero.
 */
export function measureMp3DurationSeconds(bytes: Uint8Array): number | null {
  let offset = id3v2Length(bytes);
  let samples = 0;
  let sampleRate = 0;
  let frames = 0;
  while (offset + 4 <= bytes.length) {
    const frame = readMp3Frame(bytes, offset);
    if (!frame) {
      offset += 1;
      continue;
    }
    samples += frame.samplesPerFrame;
    sampleRate = frame.sampleRate;
    frames += 1;
    offset += frame.length;
  }
  if (!frames || !sampleRate) return null;
  return samples / sampleRate;
}

/** Sums measured ayah files into one span duration. A missing measurement makes the total null. */
export function sumMeasuredSeconds(parts: Array<number | null>): number | null {
  if (!parts.length) return null;
  let total = 0;
  for (const part of parts) {
    if (part === null || !Number.isFinite(part) || part <= 0) return null;
    total += part;
  }
  return total;
}
