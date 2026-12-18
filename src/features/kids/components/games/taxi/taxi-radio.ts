/**
 * The radio in the taxi: one shaabi-flavoured loop, written here and
 * synthesised in code.
 *
 * Why it is written rather than licensed: real shaabi recordings are in
 * copyright, and nothing in that catalogue is licensed for use inside an app.
 * The two honest alternatives were a paid library (a monthly cost) or a
 * Creative Commons beat by a stranger (a credit line in a game that is ours).
 * A loop written here belongs to us, needs no attribution, and cannot be taken
 * down.
 *
 * The honest limit, which belongs next to the code as much as in the report: a
 * synth loop has no singer. It is shaabi in feel - maqsum rhythm, hijaz scale,
 * accordion-like lead over a darbuka - and it is not a recording. If a sung
 * track is ever commissioned, the swap is RADIO_TRACK plus the schedule
 * function below; the credit line already has a field to live in.
 */

export const RADIO_TRACK = {
  title: "شارع البحر",
  artist: "Instinct",
  /** Shown wherever the game lists its music. Empty credit means none is owed. */
  credit: "",
  licence: "Original work synthesised in code. No third-party recording, no samples, no attribution required.",
  source: "composed for this game",
  bpm: 96,
} as const;

const BEAT = 60 / RADIO_TRACK.bpm;
const BAR = BEAT * 4;

/** Hijaz on D, the scale that makes a shaabi line sound like one. */
const HIJAZ = [293.66, 311.13, 369.99, 392.0, 440.0, 466.16, 523.25, 587.33];
const BASS = [73.42, 58.27, 65.41, 73.42];

/** Maqsum, in eighth notes: dum, tak-tak, dum, tak. */
const MAQSUM: Array<0 | 1 | 2> = [0, 1, 0, 1, 2, 0, 1, 0];

/** Four bars of lead, as scale degrees and lengths in beats. */
const PHRASE: Array<Array<[number, number]>> = [
  [[0, 0.75], [2, 0.25], [3, 0.5], [2, 0.5], [0, 1]],
  [[4, 0.75], [3, 0.25], [2, 0.5], [1, 0.5], [0, 1]],
  [[2, 0.5], [3, 0.5], [4, 0.5], [5, 0.5], [4, 1]],
  [[3, 0.75], [2, 0.25], [1, 0.5], [0, 1.25]],
];

function noiseBuffer(context: BaseAudioContext): AudioBuffer {
  const buffer = context.createBuffer(1, Math.floor(context.sampleRate * 0.4), context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function hit(context: BaseAudioContext, out: AudioNode, at: number, kind: "dum" | "tak" | "clap") {
  const now = at;
  if (kind === "dum") {
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(96, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.12);
    gain.gain.setValueAtTime(0.5, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.24);
    return;
  }
  const source = context.createBufferSource();
  source.buffer = noiseBuffer(context);
  const filter = context.createBiquadFilter();
  const gain = context.createGain();
  if (kind === "tak") {
    filter.type = "bandpass";
    filter.frequency.value = 2400;
    filter.Q.value = 1.1;
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
  } else {
    filter.type = "bandpass";
    filter.frequency.value = 1500;
    filter.Q.value = 0.9;
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
  }
  source.connect(filter);
  filter.connect(gain);
  gain.connect(out);
  source.start(now);
  source.stop(now + 0.14);
}

function note(
  context: BaseAudioContext,
  out: AudioNode,
  at: number,
  frequency: number,
  duration: number,
  level: number,
) {
  const osc = context.createOscillator();
  const second = context.createOscillator();
  const filter = context.createBiquadFilter();
  const gain = context.createGain();
  // Two detuned saws through a band-pass: the reedy squeeze-box sound a shaabi
  // line is played on, without sampling one.
  osc.type = "sawtooth";
  second.type = "sawtooth";
  osc.frequency.value = frequency;
  second.frequency.value = frequency * 1.004;
  filter.type = "bandpass";
  filter.frequency.value = frequency * 2.2;
  filter.Q.value = 2.6;
  const vibrato = context.createOscillator();
  const vibratoGain = context.createGain();
  vibrato.frequency.value = 5.5;
  vibratoGain.gain.value = frequency * 0.006;
  vibrato.connect(vibratoGain);
  vibratoGain.connect(osc.frequency);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(level, at + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  osc.connect(filter);
  second.connect(filter);
  filter.connect(gain);
  gain.connect(out);
  osc.start(at);
  second.start(at);
  vibrato.start(at);
  osc.stop(at + duration + 0.02);
  second.stop(at + duration + 0.02);
  vibrato.stop(at + duration + 0.02);
}

function bass(context: BaseAudioContext, out: AudioNode, at: number, frequency: number, duration: number) {
  const osc = context.createOscillator();
  const filter = context.createBiquadFilter();
  const gain = context.createGain();
  osc.type = "triangle";
  osc.frequency.value = frequency;
  filter.type = "lowpass";
  filter.frequency.value = 260;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(0.22, at + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  osc.connect(filter);
  filter.connect(gain);
  gain.connect(out);
  osc.start(at);
  osc.stop(at + duration + 0.02);
}

/** Schedule one bar of the arrangement, starting at `at`. */
export function scheduleRadioBar(context: BaseAudioContext, out: AudioNode, bar: number, at: number) {
  const eighth = BEAT / 2;
  MAQSUM.forEach((kind, step) => {
    const when = at + step * eighth;
    if (kind === 0) hit(context, out, when, "dum");
    else if (kind === 1) hit(context, out, when, "tak");
    else {
      hit(context, out, when, "clap");
      hit(context, out, when + 0.02, "clap");
    }
  });

  const root = BASS[bar % BASS.length];
  bass(context, out, at, root, BEAT * 0.9);
  bass(context, out, at + BEAT * 2, root * 1.5, BEAT * 0.8);

  const phrase = PHRASE[bar % PHRASE.length];
  let cursor = at;
  for (const [degree, beats] of phrase) {
    note(context, out, cursor, HIJAZ[degree % HIJAZ.length], beats * BEAT * 0.92, 0.09);
    cursor += beats * BEAT;
  }
}

/** Schedule a whole stretch of the loop. Used live and by the offline render. */
export function scheduleRadio(
  context: BaseAudioContext,
  out: AudioNode,
  from: number,
  until: number,
) {
  let at = from;
  let bar = 0;
  while (at < until) {
    scheduleRadioBar(context, out, bar, at);
    at += BAR;
    bar += 1;
  }
}

/**
 * The live radio: keeps a bar or two scheduled ahead of the clock, so a slow
 * frame does not leave a hole in the music.
 */
export class TaxiRadio {
  private context: BaseAudioContext | null = null;
  private gain: GainNode | null = null;
  private nextBar = 0;
  private bar = 0;
  private playing = false;

  get on() {
    return this.playing;
  }

  attach(context: BaseAudioContext, out: AudioNode) {
    if (this.context) return;
    this.context = context;
    this.gain = context.createGain();
    this.gain.gain.value = 0;
    this.gain.connect(out);
  }

  toggle(): boolean {
    this.playing = !this.playing;
    const context = this.context;
    if (!context || !this.gain) return this.playing;
    if (this.playing) {
      this.nextBar = context.currentTime + 0.06;
      this.gain.gain.setTargetAtTime(0.5, context.currentTime, 0.25);
    } else {
      this.gain.gain.setTargetAtTime(0, context.currentTime, 0.15);
    }
    return this.playing;
  }

  /** Call once a frame. Schedules ahead; does nothing while the radio is off. */
  update() {
    const context = this.context;
    if (!context || !this.gain || !this.playing) return;
    while (this.nextBar < context.currentTime + 0.8) {
      scheduleRadioBar(context, this.gain, this.bar, this.nextBar);
      this.nextBar += BAR;
      this.bar += 1;
    }
  }
}
