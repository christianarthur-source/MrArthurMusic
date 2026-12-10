import { InstrumentManifest } from '../library/catalogTypes';
import { StretchService } from '../dsp/stretchService';

/**
 * Instruments for MIDI tracks.
 *  - Sampled: multi-sampled MP3s from the site's /audio/samples/ (nearest-sample
 *    repitch, amplitude envelope). Drum kits map GM drum notes to one-shots.
 *  - Synth presets ("synth:*"): oscillator voices; always available offline.
 * Voices are scheduled with exact start/stop times; nothing depends on timers.
 */

export interface Voice {
  stop(when: number): void;
}

export interface InstrumentDescriptor {
  id: string;
  name: string;
  family: string;
  kind: 'melodic' | 'drumkit';
  range?: [number, number];
}

/** Per-track settings handed to every note (only samplers use them). */
export interface NoteOptions {
  /** See InstrumentRef.startLevel. */
  startLevel?: number;
}

export interface PlayableInstrument {
  readonly id: string;
  readonly kind: 'melodic' | 'drumkit';
  noteOn(ctx: BaseAudioContext, dest: AudioNode, pitch: number, velocity: number, when: number, offset?: number, opts?: NoteOptions): Voice;
  /** Seconds of release tail after noteOff. */
  readonly release: number;
  /** Samplers only: get these keys ready at the recording's own speed (keys outside the always-ready range). */
  want?(pitches: Iterable<number>): void;
  /** Samplers only: resolves when every requested key has been prepared (or failed, and stays tape-style). */
  settled?(): Promise<void>;
  /** Samplers only: stop preparing keys and release them. */
  close?(): void;
}

/** Shifts a sound by whole semitones WITHOUT changing its length (runs off the audio thread). */
export type PitchShifter = (channels: Float32Array[], semitones: number, sampleRate: number, signal: AbortSignal) => Promise<Float32Array[]>;

export const SYNTH_PRESETS: InstrumentDescriptor[] = [
  { id: 'synth:lead', name: 'Synth Lead', family: 'Synth', kind: 'melodic' },
  { id: 'synth:bass', name: 'Synth Bass', family: 'Synth', kind: 'melodic' },
  { id: 'synth:pad', name: 'Warm Pad', family: 'Synth', kind: 'melodic' },
  { id: 'synth:pluck', name: 'Pluck', family: 'Synth', kind: 'melodic' },
];

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/**
 * Loudness matching. Sample sets from different sources were recorded at very different levels
 * (about 24 dB apart), so every sampled instrument is measured once when it loads and turned up or
 * down to the same loudness: the loudest 50 ms (RMS) in the first 1.5 s of each sample, median over
 * the middle of the keyboard (or every pad of a drum kit). Grand Piano sits at about the target, so
 * the default sound barely changes.
 */
export const LOUDNESS_TARGET_DB = -15;
const LOUDNESS_MAX_BOOST_DB = 30;
const LOUDNESS_MAX_CUT_DB = -15;

/** Loudest 50 ms RMS in the first 1.5 s (power averaged over channels, so out-of-phase stereo is not under-read). */
export function sampleLoudness(channels: Float32Array[], sampleRate: number): { rms: number; peak: number } {
  const n = Math.min(channels[0]?.length ?? 0, Math.round(sampleRate * 1.5));
  const w = Math.max(1, Math.round(sampleRate * 0.05));
  const hop = Math.max(1, w >> 1);
  const nCh = Math.max(1, channels.length);
  let best = 0;
  let peak = 0;
  for (let s = 0; s < Math.max(1, n - w); s += hop) {
    let sum = 0;
    const end = Math.min(n, s + w);
    for (const d of channels) {
      for (let i = s; i < end; i++) {
        const v = d[i];
        sum += v * v;
        const a = v < 0 ? -v : v;
        if (a > peak) peak = a;
      }
    }
    best = Math.max(best, Math.sqrt(sum / (nCh * Math.max(1, end - s))));
  }
  return { rms: best, peak };
}

/** Linear gain that brings a set of samples to LOUDNESS_TARGET_DB without pushing any peak past full scale. */
export function matchLoudness(samples: Map<number, { channels: Float32Array[]; sampleRate: number }>, kind: 'melodic' | 'drumkit'): number {
  let keys = [...samples.keys()];
  if (kind === 'melodic') {
    const mid = keys.filter((k) => k >= 45 && k <= 79);
    if (mid.length) keys = mid;
  }
  const measured = keys.map((k) => sampleLoudness(samples.get(k)!.channels, samples.get(k)!.sampleRate)).filter((m) => m.rms > 1e-5);
  if (!measured.length) return 1;
  const rms = measured.map((m) => m.rms).sort((a, b) => a - b);
  const median = rms.length % 2 ? rms[rms.length >> 1] : (rms[rms.length / 2 - 1] + rms[rms.length / 2]) / 2;
  const db = Math.max(LOUDNESS_MAX_CUT_DB, Math.min(LOUDNESS_MAX_BOOST_DB, LOUDNESS_TARGET_DB - 20 * Math.log10(median)));
  let gain = Math.pow(10, db / 20);
  const peak = Math.max(...measured.map((m) => m.peak));
  if (peak * gain > 1) gain = Math.max(Math.pow(10, LOUDNESS_MAX_CUT_DB / 20), 1 / peak);
  return gain;
}

/**
 * Melodic sets: one gain per sample, so an instrument is just as loud low and high on the keyboard
 * (some sets were recorded 25 dB softer at the bottom). Drum kits keep ONE gain for the whole kit,
 * so the balance between kick, snare and cymbals stays as recorded.
 */
export function loudnessGains(samples: Map<number, { channels: Float32Array[]; sampleRate: number }>, kind: 'melodic' | 'drumkit'): Map<number, number> {
  if (kind === 'drumkit') {
    const g = kitGain(samples);
    return new Map([...samples.keys()].map((k) => [k, g]));
  }
  return new Map([...samples].map(([k, v]) => [k, matchLoudness(new Map([[k, v]]), kind)]));
}

/** Beat loudness a kit is brought to (RMS of one bar of kick, snare and eighth-note hi-hat). */
export const KIT_TARGET_DB = -21;

/**
 * Drum kits are levelled on what students actually hear: one bar at 100 BPM of kick on 1 and 3,
 * snare on 2 and 4, and hi-hat eighths (velocity 80). Pads ring for very different lengths, so this
 * uses each pad's whole energy, not its loudest moment. Missing pads fall back to GM neighbours.
 */
export function kitGain(samples: Map<number, { channels: Float32Array[]; sampleRate: number }>): number {
  let peak = 0;
  const energy = (k: number[]) => {
    const hit = k.find((n) => samples.has(n));
    if (hit === undefined) return 0;
    const { channels, sampleRate } = samples.get(hit)!;
    for (const d of channels) for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
    const n = Math.min(channels[0].length, Math.round(sampleRate * 2.4));
    let sum = 0;
    for (const d of channels) for (let i = 0; i < n; i++) sum += d[i] * d[i];
    return sum / channels.length / sampleRate; // energy in "full-scale seconds"
  };
  const v = velGain(100) * 0.9;
  const h = velGain(80) * 0.9;
  const total = 2 * energy([36, 35]) * v * v + 2 * energy([38, 40, 37]) * v * v + 8 * energy([42, 44, 46]) * h * h;
  if (total <= 1e-9) return 1;
  const rms = Math.sqrt(total / 2.4);
  const db = Math.max(LOUDNESS_MAX_CUT_DB, Math.min(LOUDNESS_MAX_BOOST_DB, KIT_TARGET_DB - 20 * Math.log10(rms)));
  let gain = Math.pow(10, db / 20);
  // Kick, snare and hi-hat may reach about +3 dB over full scale at velocity 127: the track fader and the
  // master's summing headroom and limiter take care of that, and very spiky kits still get loud enough.
  const KIT_PEAK_MAX = 1.4;
  if (peak * gain * 0.9 > KIT_PEAK_MAX) gain = Math.max(Math.pow(10, LOUDNESS_MAX_CUT_DB / 20), KIT_PEAK_MAX / (peak * 0.9));
  return gain;
}

/** Synth presets: hand-set trims so each sits at the same loudness as the matched samples. */
const SYNTH_TRIM: Record<string, number> = { lead: 0.54, bass: 0.7, pad: 0.62, pluck: 0.57 };
const velGain = (v: number) => Math.pow(v / 127, 1.6);

class SynthInstrument implements PlayableInstrument {
  readonly kind = 'melodic' as const;
  readonly release: number;
  constructor(
    readonly id: string,
    private preset: string,
  ) {
    this.release = preset === 'pad' ? 0.6 : preset === 'pluck' ? 0.15 : 0.08;
  }
  noteOn(ctx: BaseAudioContext, dest: AudioNode, pitch: number, velocity: number, when: number): Voice {
    const f = mtof(pitch);
    const amp = ctx.createGain();
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    const oscs: OscillatorNode[] = [];
    const add = (type: OscillatorType, detune: number, freq = f) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      o.detune.value = detune;
      o.connect(filt);
      oscs.push(o);
    };
    const peak = velGain(velocity) * 0.22 * (SYNTH_TRIM[this.preset] ?? 1);
    let attack = 0.004;
    let sustain = peak * 0.7;
    switch (this.preset) {
      case 'bass':
        add('sawtooth', 0);
        add('square', 0, f / 2);
        filt.frequency.setValueAtTime(Math.min(8000, f * 8), when);
        filt.frequency.exponentialRampToValueAtTime(Math.max(80, f * 2), when + 0.25);
        sustain = peak * 0.8;
        break;
      case 'pad':
        add('sawtooth', -8);
        add('sawtooth', 8);
        add('triangle', 0, f / 2);
        filt.frequency.value = Math.min(6000, f * 4);
        attack = 0.35;
        sustain = peak * 0.9;
        break;
      case 'pluck':
        add('triangle', 0);
        add('square', 5);
        filt.frequency.setValueAtTime(Math.min(12000, f * 12), when);
        filt.frequency.exponentialRampToValueAtTime(Math.max(200, f * 1.5), when + 0.3);
        sustain = peak * 0.15;
        break;
      default:
        add('sawtooth', -5);
        add('square', 5);
        filt.frequency.value = Math.min(9000, f * 6);
        filt.Q.value = 2;
    }
    filt.connect(amp).connect(dest);
    amp.gain.setValueAtTime(0, when);
    amp.gain.linearRampToValueAtTime(peak, when + attack);
    amp.gain.setTargetAtTime(sustain, when + attack, 0.1);
    for (const o of oscs) o.start(when);
    const release = this.release;
    return {
      stop(at: number) {
        const t = Math.max(at, when + 0.005);
        amp.gain.cancelScheduledValues(t);
        amp.gain.setTargetAtTime(0, t, release / 4);
        for (const o of oscs) o.stop(t + release + 0.05);
        oscs[0].onended = () => amp.disconnect();
      },
    };
  }
}

class SampledInstrument implements PlayableInstrument {
  readonly release: number;
  private notes: number[];
  constructor(
    readonly id: string,
    readonly kind: 'melodic' | 'drumkit',
    protected samples: Map<number, AudioBuffer>,
    /** Loudness-matching gain per sample key (see loudnessGains); missing keys play at 1. */
    readonly levels: Map<number, number> = new Map(),
  ) {
    this.notes = [...samples.keys()].sort((a, b) => a - b);
    this.release = kind === 'drumkit' ? 0 : 0.25;
  }

  /** Add a sound that is ready to play exactly at `note` (used as soon as it exists). */
  protected addSample(note: number, buf: AudioBuffer) {
    this.samples.set(note, buf);
    this.notes = [...this.samples.keys()].sort((a, b) => a - b);
  }

  /** Seconds of the sound to skip at the start of every note. */
  protected startSkip(_opts?: NoteOptions): number {
    return 0;
  }

  /** Called when a key had no sound of its own and a neighbour was repitched instead. */
  protected onMiss(_pitch: number): void {}

  private nearest(pitch: number): number {
    let best = this.notes[0];
    for (const n of this.notes) if (Math.abs(n - pitch) < Math.abs(best - pitch)) best = n;
    return best;
  }

  noteOn(ctx: BaseAudioContext, dest: AudioNode, pitch: number, velocity: number, when: number, offset = 0, opts?: NoteOptions): Voice {
    const silent: Voice = { stop() {} };
    let root: number;
    if (this.kind === 'drumkit') {
      if (!this.samples.has(pitch)) return silent;
      root = pitch;
    } else {
      if (!this.notes.length) return silent;
      root = this.nearest(pitch);
      if (root !== pitch) this.onMiss(pitch);
    }
    const buf = this.samples.get(root)!;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const rate = this.kind === 'drumkit' ? 1 : Math.pow(2, (pitch - root) / 12);
    src.playbackRate.value = rate;
    const amp = ctx.createGain();
    const g = velGain(velocity) * (this.kind === 'drumkit' ? 0.9 : 0.8) * (this.levels.get(root) ?? 1);
    amp.gain.setValueAtTime(0, when);
    amp.gain.linearRampToValueAtTime(g, when + 0.002);
    src.connect(amp).connect(dest);
    src.start(when, Math.min(this.startSkip(opts) + offset * rate, buf.duration - 0.001));
    src.onended = () => amp.disconnect();
    const kind = this.kind;
    const release = this.release;
    return {
      stop(at: number) {
        if (kind === 'drumkit') return; // one-shots ring out naturally
        const t = Math.max(at, when + 0.005);
        amp.gain.cancelScheduledValues(t);
        amp.gain.setValueAtTime(g, t);
        amp.gain.setTargetAtTime(0, t, release / 4);
        try {
          src.stop(t + release + 0.05);
        } catch {
          /* already stopped */
        }
      },
    };
  }
}

/** Instrument id for a sampler built from a project audio asset ("sampler:<asset key>"). */
export const SAMPLER_PREFIX = 'sampler:';
/** The key on the keyboard that plays a sampler's sound at its recorded pitch (middle C). */
export const SAMPLER_ROOT = 60;
const SAMPLER_MAX_SEC = 8;
/** Default "sound starts at" loudness (fraction of the recording's peak) and the slider's top end. */
export const SAMPLER_START_DEFAULT = 0.04;
export const SAMPLER_START_MAX = 0.4;
/** The recording keeps everything louder than this before its start (so the slider can reach back to it). */
const SAMPLER_LEAD_FLOOR = 0.004;
const SAMPLER_PREROLL_SEC = 0.004;

/**
 * Prepare a recording to be played as an instrument: cut the silence before and after it,
 * keep at most 8 s, and bring the peak up to a steady level so every sampler is about as loud.
 */
export function trimSample(ctx: BaseAudioContext, buf: AudioBuffer): AudioBuffer {
  const chans = Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c));
  let peak = 0;
  for (const d of chans) for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
  if (peak < 1e-4) return buf;
  // Keep nearly everything before the sound (the user's "sound starts at" slider decides where a note begins);
  // the end is cut at the usual level.
  const leadThr = peak * SAMPLER_LEAD_FLOOR;
  const tailThr = peak * SAMPLER_START_DEFAULT;
  let first = buf.length;
  let last = 0;
  for (const d of chans) {
    for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) > leadThr) { first = Math.min(first, i); break; }
    for (let i = d.length - 1; i >= 0; i--) if (Math.abs(d[i]) > tailThr) { last = Math.max(last, i); break; }
  }
  const sr = buf.sampleRate;
  const start = Math.max(0, first - Math.round(0.004 * sr));
  const end = Math.min(buf.length, last + Math.round(0.08 * sr), start + SAMPLER_MAX_SEC * sr);
  const len = Math.max(1, end - start);
  const out = ctx.createBuffer(buf.numberOfChannels, len, sr);
  const gain = Math.min(8, 0.8 / peak);
  const fade = Math.min(len, Math.round(0.01 * sr));
  chans.forEach((d, c) => {
    const o = out.getChannelData(c);
    for (let i = 0; i < len; i++) o[i] = d[start + i] * gain * (i >= len - fade ? (len - i) / fade : 1);
  });
  return out;
}

/** Keys within this many semitones of middle C are prepared as soon as a sampler loads. */
export const SAMPLER_SPAN = 12;
/** Keys farther out (up to this far) are prepared the first time they are asked for. */
export const SAMPLER_SPAN_FAR = 24;
const SAMPLER_QUALITY = 'fast' as const;

/**
 * A recording played across the keyboard at ONE speed.
 * Playing the recording faster for higher keys (and slower for lower ones) also makes it shorter / longer.
 * Instead, a pitched copy of the same length is prepared for each key in the background and played as-is,
 * so a note starts exactly as fast as any other instrument's (no work at note time).
 * Until a key's copy is ready the nearest ready key is repitched the old way, so nothing ever waits or goes quiet.
 * Voice character moves with pitch (higher = smaller, lower = bigger); only the speed stays put.
 */
class SamplerInstrument extends SampledInstrument {
  private tail: Promise<void> = Promise.resolve();
  private requested = new Set<number>();
  private abort = new AbortController();
  private warned = false;

  constructor(
    id: string,
    private ctx: BaseAudioContext,
    private base: AudioBuffer,
    private shift: PitchShifter | null,
  ) {
    super(id, 'melodic', new Map([[SAMPLER_ROOT, base]]));
    if (!shift) return;
    for (let d = 1; d <= SAMPLER_SPAN; d++) {
      this.queue(SAMPLER_ROOT + d);
      this.queue(SAMPLER_ROOT - d);
    }
  }

  settled(): Promise<void> {
    return this.tail;
  }

  private peak = 0;
  private skips = new Map<number, number>();

  /** Seconds before the sound reaches `startLevel` of its peak (a few ms of lead-in kept). Same on every key. */
  protected override startSkip(opts?: NoteOptions): number {
    const level = Math.min(SAMPLER_START_MAX, Math.max(0, opts?.startLevel ?? SAMPLER_START_DEFAULT));
    const key = Math.round(level * 1000);
    const hit = this.skips.get(key);
    if (hit !== undefined) return hit;
    if (!this.peak) for (let c = 0; c < this.base.numberOfChannels; c++) for (const v of this.base.getChannelData(c)) this.peak = Math.max(this.peak, Math.abs(v));
    const thr = this.peak * (key / 1000);
    let first = this.base.length;
    for (let c = 0; c < this.base.numberOfChannels; c++) {
      const d = this.base.getChannelData(c);
      for (let i = 0; i < first; i++) if (Math.abs(d[i]) > thr) { first = i; break; }
    }
    const sec = first >= this.base.length ? 0 : Math.max(0, first / this.base.sampleRate - SAMPLER_PREROLL_SEC);
    this.skips.set(key, sec);
    return sec;
  }

  close() {
    this.abort.abort();
  }

  want(pitches: Iterable<number>) {
    for (const p of pitches) this.queue(p);
  }

  protected override onMiss(pitch: number) {
    this.queue(pitch);
  }

  private queue(pitch: number) {
    const d = pitch - SAMPLER_ROOT;
    if (!this.shift || d === 0 || Math.abs(d) > SAMPLER_SPAN_FAR || this.requested.has(pitch) || this.abort.signal.aborted) return;
    this.requested.add(pitch);
    this.tail = this.tail.then(() => this.make(pitch, d));
  }

  private async make(pitch: number, d: number) {
    const signal = this.abort.signal;
    if (signal.aborted || !this.shift) return;
    // Within one octave shift the recording directly; farther keys shift the octave key again.
    const edge = Math.sign(d) * SAMPLER_SPAN;
    const from = Math.abs(d) <= SAMPLER_SPAN ? this.base : this.samples.get(SAMPLER_ROOT + edge);
    const semitones = Math.abs(d) <= SAMPLER_SPAN ? d : d - edge;
    if (!from) return; // the octave key failed to prepare; this key stays tape-style
    try {
      const channels = Array.from({ length: from.numberOfChannels }, (_, c) => from.getChannelData(c));
      const out = await this.shift(channels, semitones, from.sampleRate, signal);
      if (signal.aborted || !out.length) return;
      const buf = this.ctx.createBuffer(out.length, out[0].length, from.sampleRate);
      out.forEach((ch, c) => buf.copyToChannel(ch as Float32Array<ArrayBuffer>, c));
      this.addSample(pitch, buf);
    } catch (err) {
      if (signal.aborted) return;
      if (!this.warned) {
        this.warned = true;
        console.warn('[daw] could not keep the sampler at one speed on some keys; they play tape-style', err);
      }
    }
  }
}

/** Loads the manifest and instruments on demand; decoded samples are shared. */
export class InstrumentBank {
  private manifestPromise: Promise<InstrumentManifest | null> | null = null;
  private loaded = new Map<string, PlayableInstrument>();
  private loading = new Map<string, Promise<PlayableInstrument>>();
  error: string | null = null;
  /** Supplies the audio for "sampler:" instruments (set by the engine). */
  sampleSource: ((assetKey: string) => Promise<AudioBuffer | undefined>) | null = null;
  /** Keeps sampler speed constant across keys. Defaults to the stretch worker; null = classic tape-style repitch. */
  shifter: PitchShifter | null | undefined = undefined;
  private stretch: StretchService | null = null;

  constructor(
    private ctx: BaseAudioContext,
    private manifestUrl = '/daw-library/instruments.json',
    private fetchBytes: (url: string) => Promise<ArrayBuffer> = (u) => fetch(u).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.arrayBuffer();
    }),
  ) {}

  async list(): Promise<InstrumentDescriptor[]> {
    const m = await this.loadManifest();
    const sampled: InstrumentDescriptor[] = (m?.instruments ?? []).map((i) => ({ id: i.id, name: i.name, family: i.family, kind: i.kind, range: i.range }));
    return [...sampled, ...SYNTH_PRESETS];
  }

  private loadManifest(): Promise<InstrumentManifest | null> {
    if (!this.manifestPromise) {
      this.manifestPromise = fetch(this.manifestUrl, { cache: 'no-cache' })
        .then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.json() as Promise<InstrumentManifest>;
        })
        .then((m) => m)
        .catch((err: unknown) => {
          this.error = `Sampled instruments unavailable (${err instanceof Error ? err.message : err}); using synth sounds.`;
          return null;
        });
    }
    return this.manifestPromise;
  }

  private pitchShifter(): PitchShifter | null {
    if (this.shifter !== undefined) return this.shifter;
    if (typeof Worker === 'undefined') return null;
    return (channels, semitones, sampleRate, signal) => {
      this.stretch ??= new StretchService();
      return this.stretch.process(channels, { ratio: 1, semitones, quality: SAMPLER_QUALITY, sampleRate }, signal);
    };
  }

  /** Stop background work and free the keys of every sampler. */
  dispose() {
    for (const inst of this.loaded.values()) inst.close?.();
    this.stretch?.dispose();
    this.stretch = null;
  }

  get(id: string): PlayableInstrument | undefined {
    return this.loaded.get(id);
  }

  async load(id: string): Promise<PlayableInstrument> {
    const have = this.loaded.get(id);
    if (have) return have;
    const inflight = this.loading.get(id);
    if (inflight) return inflight;
    const p = this.doLoad(id).then((inst) => {
      this.loaded.set(id, inst);
      this.loading.delete(id);
      return inst;
    });
    p.catch(() => this.loading.delete(id));
    this.loading.set(id, p);
    return p;
  }

  private async doLoad(id: string): Promise<PlayableInstrument> {
    if (id.startsWith('synth:')) return new SynthInstrument(id, id.slice(6));
    if (id.startsWith(SAMPLER_PREFIX)) {
      const buf = await this.sampleSource?.(id.slice(SAMPLER_PREFIX.length)).catch(() => undefined);
      if (!buf) throw new Error('The sound for this sampler is not available on this computer.');
      return new SamplerInstrument(id, this.ctx, trimSample(this.ctx, buf), this.pitchShifter());
    }
    const m = await this.loadManifest();
    const def = m?.instruments.find((i) => i.id === id);
    if (!m || !def) {
      // Unknown or unavailable sampled instrument: fall back to a synth so the part still plays.
      return new SynthInstrument(id, 'lead');
    }
    const samples = new Map<number, AudioBuffer>();
    await Promise.all(
      Object.entries(def.samples).map(async ([note, rel]) => {
        const url = new URL(rel, new URL(m.baseUrl, location.href)).href;
        try {
          const bytes = await this.fetchBytes(url);
          samples.set(Number(note), await this.ctx.decodeAudioData(bytes));
        } catch (err) {
          console.warn(`[daw] sample failed: ${url}`, err);
        }
      }),
    );
    if (samples.size === 0) return new SynthInstrument(id, 'lead');
    const measure = new Map([...samples].map(([k, b]) => [k, { channels: Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c)), sampleRate: b.sampleRate }]));
    return new SampledInstrument(id, def.kind, samples, loudnessGains(measure, def.kind));
  }
}
