/**
 * All game sound is synthesized with Web Audio, so there are no audio files to
 * download or license: wind, footsteps in snow, axe and anchor clinks, falls,
 * pickups and fanfares.
 */
export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private noise: AudioBuffer | null = null;
  muted = localStorage.getItem('summit8000:muted') === '1';

  /** Browsers only allow audio after a click or key press. */
  unlock(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.6;
    this.master.connect(ctx.destination);

    // Two seconds of white noise, reused for wind, steps and slides.
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 400;
    this.windFilter.Q.value = 0.8;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    src.connect(this.windFilter).connect(this.windGain).connect(this.master);
    src.start();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    localStorage.setItem('summit8000:muted', muted ? '1' : '0');
    if (this.master && this.ctx)
      this.master.gain.setTargetAtTime(muted ? 0 : 0.6, this.ctx.currentTime, 0.05);
  }

  /** Wind loudness and pitch follow the wind speed (km/h). */
  wind(kmh: number, sheltered: boolean): void {
    if (!this.ctx || !this.windGain || !this.windFilter) return;
    const t = this.ctx.currentTime;
    const level = sheltered ? 0.03 : Math.min(0.5, 0.03 + kmh / 220);
    this.windGain.gain.setTargetAtTime(level, t, 0.4);
    this.windFilter.frequency.setTargetAtTime(250 + kmh * 9 + Math.sin(t * 0.7) * 80, t, 0.5);
  }

  private burst(freq: number, dur: number, gain: number, type: BiquadFilterType = 'lowpass'): void {
    if (!this.ctx || !this.noise || !this.master) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random() * 1.5, dur + 0.05);
  }

  private tone(
    freq: number,
    dur: number,
    gain: number,
    type: OscillatorType = 'sine',
    delay = 0,
  ): void {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = ctx.createGain();
    const t = ctx.currentTime + delay;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /** Crunch of a boot in hard snow. */
  step(): void {
    this.burst(1400 + Math.random() * 600, 0.09, 0.22);
  }

  /** Steel on ice: placing an anchor. */
  clink(): void {
    this.tone(2400, 0.25, 0.12, 'triangle');
    this.tone(3600, 0.15, 0.06, 'sine', 0.02);
  }

  fall(): void {
    if (!this.ctx || !this.noise || !this.master) return;
    this.burst(900, 1.2, 0.35, 'bandpass');
    this.tone(220, 0.4, 0.08, 'sawtooth');
  }

  thud(): void {
    this.tone(70, 0.35, 0.4, 'sine');
    this.burst(300, 0.3, 0.3);
  }

  pickup(): void {
    this.tone(880, 0.12, 0.15, 'triangle');
    this.tone(1320, 0.2, 0.12, 'triangle', 0.08);
  }

  objective(): void {
    [523, 659, 784].forEach((f, i) => this.tone(f, 0.25, 0.12, 'triangle', i * 0.1));
  }

  fanfare(): void {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.45, 0.14, 'triangle', i * 0.14));
    this.tone(1047, 1.2, 0.1, 'sine', 0.6);
  }

  fail(): void {
    [392, 330, 262].forEach((f, i) => this.tone(f, 0.45, 0.12, 'sawtooth', i * 0.2));
  }

  warning(): void {
    this.tone(880, 0.15, 0.1, 'square');
    this.tone(880, 0.15, 0.1, 'square', 0.25);
  }

  click(): void {
    this.tone(1200, 0.05, 0.06, 'square');
  }
}
