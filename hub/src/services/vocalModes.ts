/**
 * Basic karaoke / vocal tools for any stereo Web Audio source (the Audio Studio's files and the
 * YouTube audio enhancer window).
 *
 *  - normal: unchanged.
 *  - remove (karaoke): left minus right. Whatever is mixed dead centre, usually the lead vocal, cancels
 *    out. The bass (also centred) is kept by adding back the low end of the centre. Works on most studio
 *    stereo recordings; it cannot work on mono audio, and reverb or doubled vocals leave a ghost.
 *  - focus: the centre of the mix with the voice range lifted, so a sung line stands out. A rough
 *    effect, not true vocal isolation.
 */

export type VocalMode = 'normal' | 'remove' | 'focus';

export const VOCAL_MODE_LABELS: Record<VocalMode, string> = {
  normal: 'Original',
  remove: 'Karaoke (remove vocals)',
  focus: 'Voice focus'
};

export interface VocalModeStage {
  input: AudioNode;
  output: AudioNode;
  setMode: (mode: VocalMode) => void;
}

const BASS_SPLIT_HZ = 140;

export function createVocalModeStage(ctx: BaseAudioContext, initial: VocalMode = 'normal'): VocalModeStage {
  const input = ctx.createGain();
  input.channelCount = 2;
  input.channelCountMode = 'explicit';
  input.channelInterpretation = 'speakers';
  const output = ctx.createGain();

  const splitter = ctx.createChannelSplitter(2);
  input.connect(splitter);

  // Original stereo
  const normalGain = ctx.createGain();
  input.connect(normalGain);
  normalGain.connect(output);

  // Mid = (L + R) / 2 and Side = L − R
  const midL = ctx.createGain();
  const midR = ctx.createGain();
  midL.gain.value = 0.5;
  midR.gain.value = 0.5;
  const mid = ctx.createGain();
  splitter.connect(midL, 0);
  splitter.connect(midR, 1);
  midL.connect(mid);
  midR.connect(mid);

  const sideL = ctx.createGain();
  const sideR = ctx.createGain();
  sideL.gain.value = 1;
  sideR.gain.value = -1;
  const side = ctx.createGain();
  splitter.connect(sideL, 0);
  splitter.connect(sideR, 1);
  sideL.connect(side);
  sideR.connect(side);

  // Karaoke: side above the bass split + centre below it
  const removeGain = ctx.createGain();
  const sideHigh = ctx.createBiquadFilter();
  sideHigh.type = 'highpass';
  sideHigh.frequency.value = BASS_SPLIT_HZ;
  side.connect(sideHigh);
  sideHigh.connect(removeGain);
  const bassA = ctx.createBiquadFilter();
  const bassB = ctx.createBiquadFilter();
  bassA.type = bassB.type = 'lowpass';
  bassA.frequency.value = bassB.frequency.value = BASS_SPLIT_HZ;
  mid.connect(bassA);
  bassA.connect(bassB);
  bassB.connect(removeGain);
  removeGain.connect(output);

  // Voice focus: centre only, low end trimmed, presence lifted
  const focusGain = ctx.createGain();
  const focusLow = ctx.createBiquadFilter();
  focusLow.type = 'highpass';
  focusLow.frequency.value = 180;
  const presence = ctx.createBiquadFilter();
  presence.type = 'peaking';
  presence.frequency.value = 2800;
  presence.Q.value = 0.9;
  presence.gain.value = 6;
  const air = ctx.createBiquadFilter();
  air.type = 'lowpass';
  air.frequency.value = 9000;
  mid.connect(focusLow);
  focusLow.connect(presence);
  presence.connect(air);
  air.connect(focusGain);
  focusGain.connect(output);

  const gains: Record<VocalMode, GainNode> = { normal: normalGain, remove: removeGain, focus: focusGain };

  const setMode = (mode: VocalMode) => {
    const now = ctx.currentTime;
    (Object.keys(gains) as VocalMode[]).forEach((m) => {
      const g = gains[m].gain;
      g.cancelScheduledValues(now);
      g.setTargetAtTime(m === mode ? 1 : 0, now, 0.03);
    });
  };

  (Object.keys(gains) as VocalMode[]).forEach((m) => (gains[m].gain.value = m === initial ? 1 : 0));

  return { input, output, setMode };
}
