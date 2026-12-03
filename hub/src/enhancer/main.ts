/**
 * Audio Enhancer window for the Staff Room's YouTube player (opened from the YouTube screen).
 *
 * YouTube's sound is sealed inside its frame, so this window captures the Staff Room tab's audio with
 * Chrome's tab sharing, asks Chrome not to play the original (suppressLocalAudioPlayback) and plays a
 * processed copy: vocal mode → leveling → boost → limiter. It is its own window because a tab that
 * captured itself would also capture (and so silence or echo) its own processed output.
 *
 * Settings stay on this device. The Hub hears the on/off status over a BroadcastChannel.
 */
import { createVocalModeStage, type VocalMode } from '../services/vocalModes';

type Level = 'off' | 'light' | 'strong';

const SETTINGS_KEY = 'hub_ui:enhancer';
export const ENHANCER_CHANNEL = 'staffroom-audio-enhancer';

const LEVELS: Record<Level, { threshold: number; ratio: number; knee: number; attack: number; release: number; makeupDb: number }> = {
  off: { threshold: 0, ratio: 1, knee: 0, attack: 0.01, release: 0.25, makeupDb: 0 },
  light: { threshold: -24, ratio: 3, knee: 12, attack: 0.01, release: 0.25, makeupDb: 4 },
  strong: { threshold: -38, ratio: 8, knee: 6, attack: 0.003, release: 0.2, makeupDb: 10 }
};

const settings: { boostDb: number; level: Level; mode: VocalMode } = (() => {
  const fallback = { boostDb: 6, level: 'light' as Level, mode: 'normal' as VocalMode };
  try {
    return { ...fallback, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') };
  } catch {
    return fallback;
  }
})();
const saveSettings = () => {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // not remembered; still works
  }
};

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const startBtn = byId<HTMLButtonElement>('start');
const stopBtn = byId<HTMLButtonElement>('stop');
const statusEl = byId<HTMLParagraphElement>('status');
const boostEl = byId<HTMLInputElement>('boost');
const boostLabel = byId<HTMLSpanElement>('boostLabel');
const meterEl = byId<HTMLDivElement>('meter');

const channel = 'BroadcastChannel' in window ? new BroadcastChannel(ENHANCER_CHANNEL) : null;

let ctx: AudioContext | null = null;
let stream: MediaStream | null = null;
let nodes: {
  vocal: ReturnType<typeof createVocalModeStage>;
  comp: DynamicsCompressorNode;
  boost: GainNode;
  analyser: AnalyserNode;
} | null = null;
let meterFrame = 0;

const dbToGain = (db: number) => Math.pow(10, db / 20);
const canCapture = () => !!navigator.mediaDevices?.getDisplayMedia;

function setStatus(text: string, kind: '' | 'live' | 'err' = '') {
  statusEl.textContent = text;
  statusEl.className = `status ${kind}`;
}

function broadcast() {
  channel?.postMessage({ type: 'status', active: !!stream, mode: settings.mode });
}

function applySettings() {
  boostEl.value = String(settings.boostDb);
  boostLabel.textContent = `+${settings.boostDb} dB`;
  document
    .querySelectorAll<HTMLButtonElement>('#levelButtons button')
    .forEach((b) => b.classList.toggle('on', b.dataset.level === settings.level));
  document
    .querySelectorAll<HTMLButtonElement>('#vocalButtons button')
    .forEach((b) => b.classList.toggle('on', b.dataset.mode === settings.mode));
  if (ctx && nodes) {
    const l = LEVELS[settings.level];
    const now = ctx.currentTime;
    nodes.comp.threshold.setTargetAtTime(l.threshold, now, 0.02);
    nodes.comp.ratio.setTargetAtTime(l.ratio, now, 0.02);
    nodes.comp.knee.setTargetAtTime(l.knee, now, 0.02);
    nodes.comp.attack.setTargetAtTime(l.attack, now, 0.02);
    nodes.comp.release.setTargetAtTime(l.release, now, 0.02);
    nodes.boost.gain.setTargetAtTime(dbToGain(settings.boostDb + l.makeupDb), now, 0.03);
    nodes.vocal.setMode(settings.mode);
  }
  broadcast();
}

function stop(message = 'Stopped. The Staff Room plays its normal sound again.') {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  cancelAnimationFrame(meterFrame);
  meterEl.style.width = '0';
  ctx?.close().catch(() => {});
  ctx = null;
  nodes = null;
  startBtn.hidden = false;
  startBtn.disabled = false;
  stopBtn.hidden = true;
  setStatus(message);
  broadcast();
}

async function start() {
  if (!canCapture()) {
    setStatus('This browser cannot share tab audio. Use Chrome on a computer or Chromebook.', 'err');
    return;
  }
  startBtn.disabled = true;
  setStatus('Pick the Staff Room tab in Chrome’s box…');
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: { displaySurface: 'browser', frameRate: 1 },
      audio: {
        // Chrome stops playing the tab's own sound while it is shared; this window plays the processed copy.
        suppressLocalAudioPlayback: true,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: 2
      },
      selfBrowserSurface: 'exclude',
      systemAudio: 'exclude',
      surfaceSwitching: 'include',
      monitorTypeSurfaces: 'exclude'
    } as DisplayMediaStreamOptions);
  } catch {
    stream = null;
    startBtn.disabled = false;
    setStatus('Sharing was cancelled (or is turned off on this device). Press Start to try again.', 'err');
    return;
  }

  const audioTrack = stream.getAudioTracks()[0];
  if (!audioTrack) {
    stream.getTracks().forEach((t) => t.stop());
    stream = null;
    startBtn.disabled = false;
    setStatus('No sound was shared. Pick a Chrome Tab and turn on “Also share tab audio”.', 'err');
    return;
  }
  // Only the sound is used; the picture stays in the Staff Room tab. Ending the picture track
  // ends the browser's "sharing" bar only when the sound track ends too.
  stream.getVideoTracks().forEach((t) => {
    t.enabled = false;
  });
  audioTrack.addEventListener('ended', () => stop('Sharing ended. Press Start to enhance again.'));

  ctx = new AudioContext({ latencyHint: 'interactive' });
  await ctx.resume();
  const source = ctx.createMediaStreamSource(new MediaStream([audioTrack]));
  const vocal = createVocalModeStage(ctx, settings.mode);
  const comp = ctx.createDynamicsCompressor();
  const boost = ctx.createGain();
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -1.5;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.001;
  limiter.release.value = 0.08;
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;

  source.connect(vocal.input);
  vocal.output.connect(comp);
  comp.connect(boost);
  boost.connect(limiter);
  limiter.connect(analyser);
  analyser.connect(ctx.destination);
  nodes = { vocal, comp, boost, analyser };

  const data = new Float32Array(analyser.fftSize);
  const tick = () => {
    if (!nodes) return;
    nodes.analyser.getFloatTimeDomainData(data);
    let peak = 0;
    for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
    meterEl.style.width = `${Math.min(100, peak * 100)}%`;
    meterFrame = requestAnimationFrame(tick);
  };
  tick();

  startBtn.hidden = true;
  stopBtn.hidden = false;
  setStatus('Enhancing the Staff Room’s sound. Keep this window open.', 'live');
  applySettings();
}

startBtn.addEventListener('click', start);
stopBtn.addEventListener('click', () => stop());
boostEl.addEventListener('input', () => {
  settings.boostDb = Number(boostEl.value);
  saveSettings();
  applySettings();
});
document.querySelectorAll<HTMLButtonElement>('#levelButtons button').forEach((b) =>
  b.addEventListener('click', () => {
    settings.level = b.dataset.level as Level;
    saveSettings();
    applySettings();
  })
);
document.querySelectorAll<HTMLButtonElement>('#vocalButtons button').forEach((b) =>
  b.addEventListener('click', () => {
    settings.mode = b.dataset.mode as VocalMode;
    saveSettings();
    applySettings();
  })
);
channel?.addEventListener('message', (e) => {
  if (e.data?.type === 'ping') broadcast();
});
window.addEventListener('pagehide', () => {
  stream?.getTracks().forEach((t) => t.stop());
  channel?.postMessage({ type: 'status', active: false });
});

if (!canCapture()) {
  startBtn.disabled = true;
  setStatus('This browser cannot share tab audio. Use Chrome on a computer or Chromebook.', 'err');
}
applySettings();
