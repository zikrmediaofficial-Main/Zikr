/**
 * Four sounds, all synthesised: an engine that follows the speed, a horn, a
 * passenger getting in and out, and the city's low wash.
 *
 * No files, nothing to download, nothing to pay for. Each one answers something
 * the player did or the car did, which is what makes a ride feel real; a library
 * of ambience would cost more and say less.
 *
 * The context is created on the first call, which comes from the gesture that
 * starts the ride, because a phone will not start audio any other way.
 */
export class TaxiAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private engine: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private washSource: AudioBufferSourceNode | null = null;
  private washGain: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private paused = false;
  private disposed = false;

  /** Create or wake the context. Safe to call on every start. */
  resume(): void {
    if (this.disposed || typeof window === "undefined") return;
    if (!this.context) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      try {
        this.context = new Ctor();
      } catch {
        return;
      }
      this.master = this.context.createGain();
      this.master.gain.value = 0.9;
      this.master.connect(this.context.destination);
      this.noise = this.makeNoise(this.context);
      this.startEngine(this.context);
      this.startWash(this.context);
    }
    if (this.context.state === "suspended") void this.context.resume();
  }

  /** ratio 0..1: how hard the taxi is pulling. */
  setSpeed(ratio: number): void {
    const context = this.context;
    if (!context || !this.engine || !this.engineFilter || !this.engineGain) return;
    const clamped = Math.max(0, Math.min(1, ratio));
    const now = context.currentTime;
    const pitch = 54 + clamped * 46;
    this.engine.frequency.setTargetAtTime(pitch, now, 0.12);
    this.engineFilter.frequency.setTargetAtTime(380 + clamped * 560, now, 0.12);
    const level = this.paused ? 0 : 0.03 + clamped * 0.045;
    this.engineGain.gain.setTargetAtTime(level, now, 0.15);
    if (this.washGain) this.washGain.gain.setTargetAtTime(this.paused ? 0 : 0.016, now, 0.3);
  }

  setPaused(value: boolean): void {
    this.paused = value;
    if (value) {
      const context = this.context;
      if (!context) return;
      this.engineGain?.gain.setTargetAtTime(0, context.currentTime, 0.08);
      this.washGain?.gain.setTargetAtTime(0, context.currentTime, 0.08);
    }
  }

  /** The taxi's own horn: two tones a Cairo driver would recognise. */
  horn(): void {
    const context = this.context;
    if (!context || !this.master || this.paused) return;
    const now = context.currentTime;
    for (const [frequency, level] of [[404, 0.05], [508, 0.035]] as const) {
      const osc = context.createOscillator();
      osc.type = "square";
      osc.frequency.value = frequency;
      const gain = context.createGain();
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(level, now + 0.012);
      gain.gain.setValueAtTime(level, now + 0.12);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.22);
    }
  }

  /** A passenger getting in, or getting out: a door, then the weight settling. */
  door(): void {
    const context = this.context;
    if (!context || !this.master || !this.noise || this.paused) return;
    const now = context.currentTime;
    const source = context.createBufferSource();
    source.buffer = this.noise;
    const band = context.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 900;
    band.Q.value = 0.8;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    source.connect(band);
    band.connect(gain);
    gain.connect(this.master);
    source.start(now);
    source.stop(now + 0.24);

    const thud = context.createOscillator();
    thud.type = "sine";
    thud.frequency.setValueAtTime(120, now);
    thud.frequency.exponentialRampToValueAtTime(64, now + 0.14);
    const thudGain = context.createGain();
    thudGain.gain.setValueAtTime(0.06, now);
    thudGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    thud.connect(thudGain);
    thudGain.connect(this.master);
    thud.start(now);
    thud.stop(now + 0.18);
  }

  dispose(): void {
    this.disposed = true;
    try {
      this.engine?.stop();
      this.washSource?.stop();
    } catch {
      // Already stopped.
    }
    this.engine = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.washSource = null;
    this.washGain = null;
    const context = this.context;
    this.context = null;
    this.master = null;
    if (context) void context.close().catch(() => undefined);
  }

  private startEngine(context: AudioContext): void {
    const osc = context.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.value = 54;
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 380;
    filter.Q.value = 1.2;
    const gain = context.createGain();
    gain.gain.value = 0;
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.master as GainNode);
    osc.start();
    this.engine = osc;
    this.engineFilter = filter;
    this.engineGain = gain;
  }

  /** The city under everything: a low wash of traffic, not a soundtrack. */
  private startWash(context: AudioContext): void {
    if (!this.noise) return;
    const source = context.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 420;
    const gain = context.createGain();
    gain.gain.value = 0;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master as GainNode);
    source.start();
    this.washSource = source;
    this.washGain = gain;
  }

  private makeNoise(context: AudioContext): AudioBuffer {
    const seconds = 2;
    const buffer = context.createBuffer(1, context.sampleRate * seconds, context.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i += 1) {
      // Brown-ish noise: a traffic wash, not hiss.
      last = (last + (Math.random() * 2 - 1) * 0.02) * 0.995;
      data[i] = last;
    }
    return buffer;
  }
}
