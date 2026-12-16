// Sounds for the secret Christmas mode in Staff Composer, made with Web Audio (no files to load).
// "Jingle Bells" (James Lord Pierpont, 1857) is in the public domain.
import { soundEngine } from './soundEngine';

const NOTE: Record<string, number> = {
  C4: 261.63, D4: 293.66, G4: 392.0,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99,
};

/** The chorus, one pitch per tap: each ornament click plays the next note. */
const CHORUS = [
  'E5', 'E5', 'E5', 'E5', 'E5', 'E5', 'E5', 'G5', 'C5', 'D5', 'E5',
  'F5', 'F5', 'F5', 'F5', 'F5', 'E5', 'E5', 'E5', 'E5', 'D5', 'D5', 'E5', 'D5', 'G5',
  'E5', 'E5', 'E5', 'E5', 'E5', 'E5', 'E5', 'G5', 'C5', 'D5', 'E5',
  'F5', 'F5', 'F5', 'F5', 'F5', 'E5', 'E5', 'E5', 'G5', 'G5', 'F5', 'D5', 'C5',
];
let chorusStep = 0;

function out(ctx: AudioContext, level: number): GainNode {
  const g = ctx.createGain();
  g.gain.value = level;
  g.connect(ctx.destination);
  return g;
}

/** A small, bright bell (like a glockenspiel with a little shimmer). */
function bell(ctx: AudioContext, dest: AudioNode, freq: number, start: number, vol = 0.18, dur = 1.1) {
  const partials: Array<[number, number]> = [[1, 1], [2, 0.32], [3, 0.12], [4.2, 0.07]];
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, start);
  g.gain.linearRampToValueAtTime(vol, start + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  g.connect(dest);
  for (const [mult, amp] of partials) {
    const o = ctx.createOscillator();
    const pg = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq * mult, start);
    pg.gain.value = amp;
    o.connect(pg);
    pg.connect(g);
    o.start(start);
    o.stop(start + dur + 0.05);
  }
}

let noiseBuf: AudioBuffer | null = null;
function noise(ctx: AudioContext): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf;
  const b = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.25), ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  noiseBuf = b;
  return b;
}

/** One shake of sleigh bells: a handful of tiny high jingles plus a little hiss. */
function shake(ctx: AudioContext, dest: AudioNode, start: number, vol = 0.07) {
  for (let j = 0; j < 7; j++) {
    const t = start + Math.random() * 0.07;
    const g = ctx.createGain();
    const len = 0.05 + Math.random() * 0.09;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol * (0.5 + Math.random() * 0.5), t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    g.connect(dest);
    const base = 2600 + Math.random() * 3400;
    for (const m of [1, 1.47, 2.09]) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(base * m, t);
      o.connect(g);
      o.start(t);
      o.stop(t + len + 0.02);
    }
  }
  const n = ctx.createBufferSource();
  n.buffer = noise(ctx);
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 6500;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(vol * 0.6, start);
  ng.gain.exponentialRampToValueAtTime(0.0001, start + 0.09);
  n.connect(hp);
  hp.connect(ng);
  ng.connect(dest);
  n.start(start);
  n.stop(start + 0.12);
}

function safe(fn: (ctx: AudioContext) => void) {
  try {
    fn(soundEngine.ensureContext());
  } catch {
    // no audio on this device: the mode still works silently
  }
}

/** Unlock fanfare: the first line of "Jingle Bells" with sleigh bells on every beat. */
export function playJingleBellsIntro() {
  safe((ctx) => {
    const dest = out(ctx, 0.9);
    const q = 60 / 150; // quarter note at 150 bpm
    const t0 = ctx.currentTime + 0.05;
    const line: Array<[string, number]> = [
      ['E5', 1], ['E5', 1], ['E5', 2],
      ['E5', 1], ['E5', 1], ['E5', 2],
      ['E5', 1], ['G5', 1], ['C5', 1.5], ['D5', 0.5], ['E5', 4],
    ];
    let t = t0;
    for (const [n, beats] of line) {
      bell(ctx, dest, NOTE[n], t, 0.17, Math.min(1.6, beats * q + 0.5));
      t += beats * q;
    }
    for (let b = 0; b < 16; b++) shake(ctx, dest, t0 + b * q, b % 2 ? 0.045 : 0.07);
  });
}

/** Clicking an ornament: the next note of the chorus, so kids can "play" the song on the tree. */
export function playNextOrnamentNote(): number {
  const n = CHORUS[chorusStep % CHORUS.length];
  chorusStep++;
  safe((ctx) => bell(ctx, out(ctx, 0.9), NOTE[n], ctx.currentTime + 0.01, 0.2, 1.2));
  return chorusStep;
}

/** Clicking the jingle bells: a happy double shake and two bell notes. */
export function playJingle() {
  safe((ctx) => {
    const dest = out(ctx, 0.9);
    const t = ctx.currentTime + 0.01;
    shake(ctx, dest, t, 0.09);
    shake(ctx, dest, t + 0.16, 0.08);
    shake(ctx, dest, t + 0.32, 0.06);
    bell(ctx, dest, NOTE.G5, t, 0.12, 0.9);
    bell(ctx, dest, NOTE.C5 * 2, t + 0.16, 0.1, 0.9);
  });
}

/** Clicking Santa: three low "ho ho ho" bells and sleigh bells. */
export function playHoHoHo() {
  safe((ctx) => {
    const dest = out(ctx, 0.9);
    const t = ctx.currentTime + 0.01;
    [NOTE.G4, NOTE.D4, NOTE.C4].forEach((f, i) => bell(ctx, dest, f, t + i * 0.28, 0.2, 0.9));
    for (let i = 0; i < 6; i++) shake(ctx, dest, t + i * 0.14, 0.05);
  });
}

/** Clicking the mistletoe: a soft sparkle going up. */
export function playSparkle() {
  safe((ctx) => {
    const dest = out(ctx, 0.9);
    const t = ctx.currentTime + 0.01;
    [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C5 * 2].forEach((f, i) => bell(ctx, dest, f * 2, t + i * 0.07, 0.07, 0.6));
  });
}
