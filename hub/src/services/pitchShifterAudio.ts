// Audio Studio playback engine: tempo and pitch change independently, plus a karaoke (vocal) stage.
// Supports MP3, WAV, OGG, M4A, AAC, FLAC (whatever the browser can decode), from this device's library.
//
//   <audio> element ──► [dry | pitch shifter] ──► vocal mode ──► analyser ──► volume ──► speakers
//
// - Tempo: the <audio> element's playbackRate with preservesPitch, the browser's own time-stretching,
//   so slowing a song down keeps it in the same key.
// - Pitch: a granular pitch shifter (AudioWorklet) that changes the key without changing the tempo.
//   At 0 semitones it is bypassed, so the original sound is untouched.
// - The file is also decoded once to draw its waveform.

import { createVocalModeStage, type VocalMode, type VocalModeStage } from './vocalModes';

export interface WaveformPoint {
  min: number;
  max: number;
  rms: number;
}

export interface TrackWaveformData {
  points: WaveformPoint[];
  duration: number;
  sampleRate: number;
  channels: number;
}

export type EngineState = 'stopped' | 'playing' | 'paused' | 'loading';

// Two read heads sweep through a short delay line at a speed set by the pitch ratio, each faded with a
// sin² window half a cycle apart (the two windows always add up to 1).
const PITCH_WORKLET = `
class StudioPitchShifter extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'ratio', defaultValue: 1, minValue: 0.25, maxValue: 4, automationRate: 'k-rate' }];
  }
  constructor() {
    super();
    this.size = 32768;
    this.buffers = [new Float32Array(this.size), new Float32Array(this.size)];
    this.write = 0;
    this.phase = 0;
    this.window = Math.round(sampleRate * 0.07);
  }
  read(buf, pos) {
    const size = this.size;
    let p = pos % size;
    if (p < 0) p += size;
    const i = Math.floor(p);
    const f = p - i;
    return buf[i] * (1 - f) + buf[(i + 1) % size] * f;
  }
  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    const ratio = parameters.ratio[0];
    const W = this.window;
    const step = (1 - ratio) / W;
    const frames = output[0].length;
    for (let n = 0; n < frames; n++) {
      const p1 = this.phase;
      const p2 = (p1 + 0.5) % 1;
      const s1 = Math.sin(Math.PI * p1);
      const s2 = Math.sin(Math.PI * p2);
      const g1 = s1 * s1;
      const g2 = s2 * s2;
      const d1 = p1 * W + 2;
      const d2 = p2 * W + 2;
      for (let ch = 0; ch < output.length; ch++) {
        const buf = this.buffers[ch] || this.buffers[0];
        const src = input[ch] || input[0];
        buf[this.write] = src ? src[n] : 0;
        output[ch][n] = this.read(buf, this.write - d1) * g1 + this.read(buf, this.write - d2) * g2;
      }
      this.write = (this.write + 1) % this.size;
      let next = this.phase + step;
      next -= Math.floor(next);
      this.phase = next;
    }
    return true;
  }
}
registerProcessor('studio-pitch-shifter', StudioPitchShifter);
`;

class AudioPlayerEngine {
  private audioCtx: AudioContext | null = null;
  private el: HTMLAudioElement | null = null;
  private currentUrl: string | null = null;
  private duration = 0;

  private dryGain: GainNode | null = null;
  private shiftGain: GainNode | null = null;
  private pitchNode: AudioWorkletNode | null = null;
  private vocalStage: VocalModeStage | null = null;
  private gainNode: GainNode | null = null;
  private analyserNode: AnalyserNode | null = null;

  private pausedAt = 0;
  private playbackRate = 1.0;
  private semitones = 0;
  private volume = 1.0;
  private vocalMode: VocalMode = 'normal';
  private state: EngineState = 'stopped';

  // A-B Looping
  private loopA: number | null = null;
  private loopB: number | null = null;

  // Waveform peak cache
  private waveformCache: Map<string, TrackWaveformData> = new Map();

  // Listeners
  private onTimeUpdateCallbacks: Set<(time: number) => void> = new Set();
  private onStateChangeCallbacks: Set<(state: EngineState) => void> = new Set();
  private onEndedCallbacks: Set<() => void> = new Set();
  private timerId: number | null = null;

  private getContext(): AudioContext {
    if (!this.audioCtx) {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      this.audioCtx = new AudioContextClass();
    }
    return this.audioCtx;
  }

  /** Builds the playback chain once (on first use). */
  private ensureGraph(): HTMLAudioElement {
    if (this.el) return this.el;
    const ctx = this.getContext();

    const el = new Audio();
    el.preload = 'auto';
    el.preservesPitch = true;
    (el as any).webkitPreservesPitch = true;
    el.addEventListener('ended', () => this.handleEnded());
    this.el = el;

    const source = ctx.createMediaElementSource(el);
    this.dryGain = ctx.createGain();
    this.shiftGain = ctx.createGain();
    this.shiftGain.gain.value = 0;
    this.vocalStage = createVocalModeStage(ctx, this.vocalMode);
    this.analyserNode = ctx.createAnalyser();
    this.analyserNode.fftSize = 256;
    this.gainNode = ctx.createGain();
    this.gainNode.gain.value = this.volume;

    source.connect(this.dryGain);
    this.dryGain.connect(this.vocalStage.input);
    this.shiftGain.connect(this.vocalStage.input);
    this.vocalStage.output.connect(this.analyserNode);
    this.analyserNode.connect(this.gainNode);
    this.gainNode.connect(ctx.destination);

    // The pitch shifter loads in the background; until then (or if this browser has no AudioWorklet)
    // the sound plays unshifted.
    if (ctx.audioWorklet) {
      const url = URL.createObjectURL(new Blob([PITCH_WORKLET], { type: 'application/javascript' }));
      ctx.audioWorklet
        .addModule(url)
        .then(() => {
          this.pitchNode = new AudioWorkletNode(ctx, 'studio-pitch-shifter', {
            numberOfInputs: 1,
            numberOfOutputs: 1,
            outputChannelCount: [2]
          });
          source.connect(this.pitchNode);
          this.pitchNode.connect(this.shiftGain!);
          this.applyPitch();
        })
        .catch((err) => console.warn('Pitch shifter unavailable:', err))
        .finally(() => URL.revokeObjectURL(url));
    }
    return el;
  }

  public async unlock(): Promise<void> {
    const ctx = this.getContext();
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch (err) {
        console.warn('AudioContext resume failed:', err);
      }
    }
  }

  // ----------------------------------------------------------------------
  // 1. Audio Loading & Decoding
  // ----------------------------------------------------------------------
  public async loadTrack(url: string, trackId: string): Promise<TrackWaveformData> {
    const ctx = this.getContext();
    const el = this.ensureGraph();
    await this.unlock();

    if (this.currentUrl !== url) {
      el.pause();
      el.src = url;
      el.load();
      this.currentUrl = url;
      this.pausedAt = 0;
    }

    const cached = this.waveformCache.get(trackId);
    if (cached) {
      this.duration = cached.duration;
      return cached;
    }

    this.setState('loading');
    try {
      const response = await fetch(url);
      const arrayBuffer = await response.arrayBuffer();
      const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
      const waveformData = this.extractWaveformData(audioBuffer, 800);
      this.waveformCache.set(trackId, waveformData);
      this.duration = audioBuffer.duration;
      this.setState('stopped');
      return waveformData;
    } catch (err) {
      console.error('Failed to load/decode audio track:', err);
      this.setState('stopped');
      throw err;
    }
  }

  public extractWaveformData(buffer: AudioBuffer, numBins: number = 800): TrackWaveformData {
    const numChannels = buffer.numberOfChannels;
    const numSamples = buffer.length;
    const samplesPerBin = Math.max(1, Math.floor(numSamples / numBins));

    const chan0 = buffer.getChannelData(0);
    const chan1 = numChannels > 1 ? buffer.getChannelData(1) : chan0;

    const points: WaveformPoint[] = new Array(numBins);

    for (let bin = 0; bin < numBins; bin++) {
      const start = bin * samplesPerBin;
      const end = Math.min(start + samplesPerBin, numSamples);

      let min = 0;
      let max = 0;
      let sumSq = 0;

      for (let i = start; i < end; i++) {
        const sample = (chan0[i] + chan1[i]) * 0.5;
        if (sample < min) min = sample;
        if (sample > max) max = sample;
        sumSq += sample * sample;
      }

      const count = Math.max(1, end - start);
      const rms = Math.sqrt(sumSq / count);

      points[bin] = {
        min: Math.max(-1, Math.min(1, min)),
        max: Math.max(-1, Math.min(1, max)),
        rms: Math.max(0, Math.min(1, rms))
      };
    }

    return {
      points,
      duration: buffer.duration,
      sampleRate: buffer.sampleRate,
      channels: numChannels
    };
  }

  public getCachedWaveform(trackId: string): TrackWaveformData | null {
    return this.waveformCache.get(trackId) || null;
  }

  // ----------------------------------------------------------------------
  // 2. Playback
  // ----------------------------------------------------------------------
  private hasLoop(): boolean {
    return this.loopA !== null && this.loopB !== null && this.loopB > this.loopA;
  }

  public play(offsetSeconds?: number): void {
    const el = this.el;
    if (!el || !this.currentUrl) return;
    this.unlock();

    let startOffset = typeof offsetSeconds === 'number' ? offsetSeconds : this.pausedAt;
    if (this.duration && startOffset >= this.duration) startOffset = 0;
    if (this.hasLoop() && (startOffset < this.loopA! || startOffset >= this.loopB!)) startOffset = this.loopA!;

    el.playbackRate = this.playbackRate;
    el.defaultPlaybackRate = this.playbackRate;
    if (Math.abs(el.currentTime - startOffset) > 0.01) el.currentTime = startOffset;
    this.pausedAt = startOffset;

    this.setState('playing');
    this.startProgressTimer();
    el.play().catch((err) => {
      console.warn('Playback was blocked or failed:', err);
      if (this.state === 'playing') {
        this.setState('paused');
        this.stopProgressTimer();
      }
    });
  }

  public pause(): void {
    if (this.state !== 'playing' || !this.el) return;
    this.el.pause();
    this.pausedAt = this.el.currentTime;
    this.setState('paused');
    this.stopProgressTimer();
  }

  public stop(): void {
    if (this.el) {
      this.el.pause();
      if (this.el.readyState > 0) this.el.currentTime = 0;
    }
    this.pausedAt = 0;
    this.setState('stopped');
    this.stopProgressTimer();
  }

  public seek(seconds: number): void {
    if (!this.el) return;
    const clamped = Math.max(0, Math.min(this.duration || seconds, seconds));
    this.pausedAt = clamped;
    this.el.currentTime = clamped;
    if (this.state !== 'playing') this.onTimeUpdateCallbacks.forEach((cb) => cb(clamped));
  }

  private handleEnded(): void {
    if (this.state !== 'playing') return;
    if (this.hasLoop()) {
      this.play(this.loopA!);
      return;
    }
    this.setState('stopped');
    this.pausedAt = 0;
    this.stopProgressTimer();
    this.onEndedCallbacks.forEach((cb) => cb());
  }

  // ----------------------------------------------------------------------
  // 3. Pitch, Speed, Volume, Vocals
  // ----------------------------------------------------------------------
  private applyPitch(): void {
    const ctx = this.audioCtx;
    if (!ctx || !this.dryGain || !this.shiftGain) return;
    const shifting = this.semitones !== 0 && !!this.pitchNode;
    if (this.pitchNode) {
      this.pitchNode.parameters.get('ratio')!.setValueAtTime(Math.pow(2, this.semitones / 12), ctx.currentTime);
    }
    const now = ctx.currentTime;
    this.dryGain.gain.setTargetAtTime(shifting ? 0 : 1, now, 0.02);
    this.shiftGain.gain.setTargetAtTime(shifting ? 1 : 0, now, 0.02);
  }

  /** Changes the key by whole semitones; the tempo stays the same. */
  public setPitch(semitones: number): void {
    this.semitones = Math.max(-12, Math.min(12, Math.round(semitones)));
    this.applyPitch();
  }

  public getPitch(): number {
    return this.semitones;
  }

  /** Changes the tempo; the key stays the same. */
  public setSpeed(rate: number): void {
    this.playbackRate = Math.max(0.25, Math.min(2.0, rate));
    if (this.el) {
      this.el.playbackRate = this.playbackRate;
      this.el.defaultPlaybackRate = this.playbackRate;
    }
  }

  public getSpeed(): number {
    return this.playbackRate;
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.gainNode && this.audioCtx) this.gainNode.gain.setValueAtTime(this.volume, this.audioCtx.currentTime);
  }

  /** Original, karaoke (vocals removed) or voice focus. */
  public setVocalMode(mode: VocalMode): void {
    this.vocalMode = mode;
    this.vocalStage?.setMode(mode);
  }

  public getVocalMode(): VocalMode {
    return this.vocalMode;
  }

  // ----------------------------------------------------------------------
  // 4. A-B Loop Controls
  // ----------------------------------------------------------------------
  public setLoopA(time: number | null): void {
    this.loopA = time;
  }

  public setLoopB(time: number | null): void {
    this.loopB = time;
  }

  public clearLoop(): void {
    this.loopA = null;
    this.loopB = null;
  }

  // ----------------------------------------------------------------------
  // 5. Position & Timer Updates
  // ----------------------------------------------------------------------
  public getCurrentTime(): number {
    if (this.state !== 'playing' || !this.el) return this.pausedAt;
    return Math.max(0, Math.min(this.duration || Infinity, this.el.currentTime));
  }

  public getDuration(): number {
    return this.duration;
  }

  public getState(): EngineState {
    return this.state;
  }

  private startProgressTimer(): void {
    this.stopProgressTimer();
    const update = () => {
      if (this.state !== 'playing') return;
      const time = this.getCurrentTime();
      if (this.hasLoop() && time >= this.loopB!) this.seek(this.loopA!);
      this.onTimeUpdateCallbacks.forEach((cb) => cb(this.getCurrentTime()));
      this.timerId = requestAnimationFrame(update);
    };
    this.timerId = requestAnimationFrame(update);
  }

  private stopProgressTimer(): void {
    if (this.timerId !== null) {
      cancelAnimationFrame(this.timerId);
      this.timerId = null;
    }
  }

  private setState(newState: EngineState): void {
    this.state = newState;
    this.onStateChangeCallbacks.forEach((cb) => cb(newState));
  }

  // ----------------------------------------------------------------------
  // 6. Event Subscriptions
  // ----------------------------------------------------------------------
  public onTimeUpdate(cb: (time: number) => void): () => void {
    this.onTimeUpdateCallbacks.add(cb);
    return () => this.onTimeUpdateCallbacks.delete(cb);
  }

  public onStateChange(cb: (state: EngineState) => void): () => void {
    this.onStateChangeCallbacks.add(cb);
    return () => this.onStateChangeCallbacks.delete(cb);
  }

  public onEnded(cb: () => void): () => void {
    this.onEndedCallbacks.add(cb);
    return () => this.onEndedCallbacks.delete(cb);
  }
}

export const studioAudioEngine = new AudioPlayerEngine();
if (typeof window !== 'undefined') {
  (window as any).studioAudioEngine = studioAudioEngine;
}
