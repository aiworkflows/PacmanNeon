/**
 * GameAudio — self-contained WebAudio synthesizer for a neon Pac-Man clone.
 *
 * Pure Web Audio API: no Phaser, no DOM manipulation, no project imports.
 * All timbres are synthesized (detuned saw/square through a lowpass, FM-ish
 * modulators, percussive gain envelopes). Two persistent loops (siren +
 * frightened warble) are started once and modulated, then torn down cleanly.
 *
 * Browser autoplay policy: the AudioContext is created lazily and must be
 * resumed from a user gesture via resume().
 */

type Ctor = new () => AudioContext;

export class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;

  private _muted = false;
  private prevMasterGain = 0.9;

  // waka alternates between two pitches on successive calls
  private wakaToggle = false;

  // ---- persistent siren loop ----
  private siren: {
    osc: OscillatorNode;
    mod: OscillatorNode;   // detuned second voice for thickness
    modGain: GainNode;
    filter: BiquadFilterNode;
    gain: GainNode;
  } | null = null;

  // ---- persistent frightened warble loop ----
  private fright: {
    osc: OscillatorNode;
    lfo: OscillatorNode;   // wobbles osc pitch
    lfoGain: GainNode;
    filter: BiquadFilterNode;
    gain: GainNode;
  } | null = null;

  constructor() {
    // Intentionally empty: context is created lazily (autoplay policy).
  }

  // ---------------------------------------------------------------------------
  // Lifecycle
  // ---------------------------------------------------------------------------

  /** Resume/create the AudioContext. Call on the first user gesture. */
  resume(): void {
    if (!this.ctx) {
      const AC: Ctor | undefined =
        (window.AudioContext as Ctor | undefined) ||
        ((window as { webkitAudioContext?: Ctor }).webkitAudioContext);
      if (!AC) {
        return;
      }
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this._muted ? 0 : this.prevMasterGain;
      this.master.connect(this.ctx.destination);
    }
    // resume() returns a promise in some browsers; we don't need to await it.
    void this.ctx.resume();
  }

  get muted(): boolean {
    return this._muted;
  }

  /** Flip mute, apply to master gain, return the NEW muted state. */
  toggleMute(): boolean {
    this._muted = !this._muted;
    if (this.master && this.ctx) {
      const now = this.ctx.currentTime;
      if (this._muted) {
        this.prevMasterGain = this.master.gain.value || this.prevMasterGain;
        this.master.gain.setValueAtTime(0, now);
      } else {
        this.master.gain.setValueAtTime(this.prevMasterGain, now);
      }
    }
    return this._muted;
  }

  /** Stop everything, close the context. */
  dispose(): void {
    this.stopLoops();
    if (this.ctx) {
      void this.ctx.close();
    }
    this.ctx = null;
    this.master = null;
  }

  // ---------------------------------------------------------------------------
  // Internal helpers
  // ---------------------------------------------------------------------------

  /** Returns ctx+master if audio is live, else null (graceful no-op). */
  private live(): { ctx: AudioContext; master: GainNode } | null {
    if (!this.ctx || !this.master) {
      return null;
    }
    return { ctx: this.ctx, master: this.master };
  }

  /**
   * Fire a short percussive tone. Creates osc(+optional detuned partner) ->
   * lowpass -> env gain -> master, ramps an envelope, then stops & disconnects
   * once the note has decayed. No unbounded node leaks.
   */
  private blip(opts: {
    type: OscillatorType;
    freqStart: number;
    freqEnd?: number;
    dur: number;
    peak: number;
    attack?: number;
    cutoff?: number;
    cutoffEnd?: number;
    detune?: number;     // cents; if set, adds a second detuned voice
    fmFreq?: number;     // modulator frequency (Hz)
    fmDepth?: number;    // modulator depth (Hz applied to carrier frequency)
    delay?: number;      // start offset (s)
  }): void {
    const l = this.live();
    if (!l) {
      return;
    }
    const { ctx, master } = l;
    const t0 = ctx.currentTime + (opts.delay ?? 0);
    const dur = opts.dur;
    const attack = opts.attack ?? 0.006;
    const end = t0 + dur;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(opts.peak, t0 + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, end);

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(opts.cutoff ?? 4000, t0);
    if (opts.cutoffEnd !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(60, opts.cutoffEnd),
        end,
      );
    }
    filter.Q.value = 6;

    const nodes: AudioNode[] = [env, filter];

    const makeOsc = (detuneCents: number): OscillatorNode => {
      const osc = ctx.createOscillator();
      osc.type = opts.type;
      osc.detune.value = detuneCents;
      osc.frequency.setValueAtTime(opts.freqStart, t0);
      if (opts.freqEnd !== undefined) {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(20, opts.freqEnd),
          end,
        );
      }
      osc.connect(filter);
      osc.start(t0);
      osc.stop(end + 0.02);
      nodes.push(osc);
      return osc;
    };

    const carrier = makeOsc(0);
    if (opts.detune !== undefined) {
      makeOsc(opts.detune);
    }

    // Optional FM: modulator -> gain -> carrier.frequency
    if (opts.fmFreq !== undefined && opts.fmDepth !== undefined) {
      const mod = ctx.createOscillator();
      mod.type = "sine";
      mod.frequency.setValueAtTime(opts.fmFreq, t0);
      const modGain = ctx.createGain();
      modGain.gain.value = opts.fmDepth;
      mod.connect(modGain);
      modGain.connect(carrier.frequency);
      mod.start(t0);
      mod.stop(end + 0.02);
      nodes.push(mod, modGain);
    }

    filter.connect(env);
    env.connect(master);

    // Clean up all nodes once the tail has finished.
    carrier.onended = () => {
      for (const n of nodes) {
        try {
          n.disconnect();
        } catch {
          // already disconnected; ignore
        }
      }
    };
  }

  // ---------------------------------------------------------------------------
  // One-shot sounds
  // ---------------------------------------------------------------------------

  /** Startup jingle: ~1s rising arpeggio. */
  startup(): void {
    if (!this.live()) {
      return;
    }
    const notes = [261.63, 329.63, 392.0, 523.25, 659.25]; // C major arpeggio up
    const step = 0.14;
    notes.forEach((f, i) => {
      this.blip({
        type: "sawtooth",
        freqStart: f,
        dur: 0.22,
        peak: 0.22,
        attack: 0.008,
        cutoff: 1200,
        cutoffEnd: 5000,
        detune: 8,
        delay: i * step,
      });
    });
    // Sparkle tail
    this.blip({
      type: "square",
      freqStart: 1046.5,
      dur: 0.35,
      peak: 0.16,
      cutoff: 6000,
      detune: 5,
      delay: notes.length * step,
    });
  }

  /** One "waka" chomp, alternating between two pitches on successive calls. */
  waka(): void {
    this.wakaToggle = !this.wakaToggle;
    const base = this.wakaToggle ? 300 : 220;
    this.blip({
      type: "square",
      freqStart: base * 1.6,
      freqEnd: base,
      dur: 0.09,
      peak: 0.2,
      attack: 0.004,
      cutoff: 1600,
      cutoffEnd: 700,
    });
  }

  /** Power-pellet energize: descending siren shift. */
  powerPellet(): void {
    this.blip({
      type: "sawtooth",
      freqStart: 720,
      freqEnd: 180,
      dur: 0.55,
      peak: 0.24,
      attack: 0.01,
      cutoff: 3200,
      cutoffEnd: 900,
      detune: 12,
      fmFreq: 60,
      fmDepth: 40,
    });
  }

  /** Ghost-eaten zap; pitch rises with comboIndex (0..3). */
  ghostEaten(comboIndex: number): void {
    const idx = Math.max(0, Math.min(3, Math.floor(comboIndex)));
    const base = 340 + idx * 150;
    this.blip({
      type: "square",
      freqStart: base,
      freqEnd: base * 2.4,
      dur: 0.2,
      peak: 0.22,
      attack: 0.003,
      cutoff: 2500,
      cutoffEnd: 7000,
      detune: 10,
      fmFreq: 90,
      fmDepth: 60,
    });
  }

  /** Descending death sweep (~1.2s). */
  death(): void {
    this.stopLoops();
    // Main falling wail.
    this.blip({
      type: "sawtooth",
      freqStart: 660,
      freqEnd: 70,
      dur: 1.2,
      peak: 0.26,
      attack: 0.02,
      cutoff: 3000,
      cutoffEnd: 300,
      detune: 14,
      fmFreq: 30,
      fmDepth: 50,
    });
    // Descending stair of blips for a "spiraling down" feel.
    const steps = [523.25, 440, 349.23, 261.63, 174.61, 110];
    steps.forEach((f, i) => {
      this.blip({
        type: "square",
        freqStart: f,
        freqEnd: f * 0.6,
        dur: 0.16,
        peak: 0.14,
        cutoff: 2000,
        cutoffEnd: 500,
        delay: 0.1 + i * 0.16,
      });
    });
  }

  /** Bright fruit chime. */
  fruit(): void {
    const notes = [659.25, 987.77, 1318.51]; // E5, B5, E6
    notes.forEach((f, i) => {
      this.blip({
        type: "triangle",
        freqStart: f,
        dur: 0.28,
        peak: 0.2,
        attack: 0.004,
        cutoff: 7000,
        detune: 4,
        delay: i * 0.07,
      });
    });
  }

  /** Ascending fanfare for an extra life. */
  extraLife(): void {
    const notes = [392.0, 523.25, 659.25, 783.99, 1046.5]; // G C E G C
    notes.forEach((f, i) => {
      this.blip({
        type: "sawtooth",
        freqStart: f,
        dur: 0.26,
        peak: 0.2,
        attack: 0.006,
        cutoff: 1500,
        cutoffEnd: 6000,
        detune: 8,
        delay: i * 0.12,
      });
    });
  }

  // ---------------------------------------------------------------------------
  // Persistent loops: siren + frightened warble
  // ---------------------------------------------------------------------------

  /** Turn the frightened warble LOOP on/off (idempotent). */
  setFrightened(active: boolean): void {
    if (active) {
      const l = this.live();
      if (!l || this.fright) {
        return; // no ctx, or already running (idempotent)
      }
      const { ctx, master } = l;
      const now = ctx.currentTime;

      const osc = ctx.createOscillator();
      osc.type = "square";
      osc.frequency.value = 420;

      const lfo = ctx.createOscillator();
      lfo.type = "sine";
      lfo.frequency.value = 8; // warble rate

      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 120; // pitch wobble depth (Hz)
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 1400;
      filter.Q.value = 4;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.12, now + 0.05);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(master);

      osc.start(now);
      lfo.start(now);

      this.fright = { osc, lfo, lfoGain, filter, gain };
    } else {
      this.teardownFright();
    }
  }

  private teardownFright(): void {
    const f = this.fright;
    if (!f) {
      return;
    }
    this.fright = null;
    const now = this.ctx ? this.ctx.currentTime : 0;
    try {
      f.gain.gain.cancelScheduledValues(now);
      f.gain.gain.setValueAtTime(Math.max(0.0001, f.gain.gain.value), now);
      f.gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
      f.osc.stop(now + 0.08);
      f.lfo.stop(now + 0.08);
    } catch {
      // context may be closing; ignore
    }
    const disconnectAll = () => {
      for (const n of [f.osc, f.lfo, f.lfoGain, f.filter, f.gain]) {
        try {
          n.disconnect();
        } catch {
          // ignore
        }
      }
    };
    f.osc.onended = disconnectAll;
  }

  /**
   * Background siren loop. Base frequency and filter cutoff rise as
   * pelletsRemaining/totalDots shrinks (fewer pellets => higher/tenser).
   * active=false stops the siren.
   */
  updateSiren(pelletsRemaining: number, totalDots: number, active: boolean): void {
    if (!active) {
      this.teardownSiren();
      return;
    }

    const l = this.live();
    if (!l) {
      return;
    }
    const { ctx, master } = l;

    // Fraction of pellets eaten: 0 at start -> 1 when board is clear.
    const remainFrac =
      totalDots > 0 ? Math.max(0, Math.min(1, pelletsRemaining / totalDots)) : 0;
    const tension = 1 - remainFrac; // 0..1, rises as pellets deplete

    const baseFreq = 180 + tension * 220;   // 180 -> 400 Hz
    const cutoff = 700 + tension * 2300;     // 700 -> 3000 Hz
    const lfoRate = 3 + tension * 5;         // 3 -> 8 Hz sweep

    if (!this.siren) {
      const now = ctx.currentTime;

      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = baseFreq;

      const mod = ctx.createOscillator();
      mod.type = "sawtooth";
      mod.detune.value = 10; // slight detune for a thicker, tenser voice
      mod.frequency.value = baseFreq;

      const modGain = ctx.createGain();
      modGain.gain.value = 0.5;

      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = cutoff;
      filter.Q.value = 3;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.08, now + 0.08);

      osc.connect(filter);
      mod.connect(modGain);
      modGain.connect(filter);
      filter.connect(gain);
      gain.connect(master);

      osc.start(now);
      mod.start(now);

      this.siren = { osc, mod, modGain, filter, gain };
    } else {
      // Modulate the existing loop smoothly.
      const now = ctx.currentTime;
      const s = this.siren;
      const glide = 0.15;
      s.osc.frequency.linearRampToValueAtTime(baseFreq, now + glide);
      s.mod.frequency.linearRampToValueAtTime(baseFreq, now + glide);
      s.filter.frequency.linearRampToValueAtTime(cutoff, now + glide);
      // lfoRate is reserved for future wobble depth; keep the value meaningful
      // by nudging detune with tension so the two voices beat a touch faster.
      s.mod.detune.linearRampToValueAtTime(6 + lfoRate, now + glide);
    }
  }

  private teardownSiren(): void {
    const s = this.siren;
    if (!s) {
      return;
    }
    this.siren = null;
    const now = this.ctx ? this.ctx.currentTime : 0;
    try {
      s.gain.gain.cancelScheduledValues(now);
      s.gain.gain.setValueAtTime(Math.max(0.0001, s.gain.gain.value), now);
      s.gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
      s.osc.stop(now + 0.1);
      s.mod.stop(now + 0.1);
    } catch {
      // context may be closing; ignore
    }
    const disconnectAll = () => {
      for (const n of [s.osc, s.mod, s.modGain, s.filter, s.gain]) {
        try {
          n.disconnect();
        } catch {
          // ignore
        }
      }
    };
    s.osc.onended = disconnectAll;
  }

  /** Immediately stop siren + frightened warble loops. */
  stopLoops(): void {
    this.teardownSiren();
    this.teardownFright();
  }
}
