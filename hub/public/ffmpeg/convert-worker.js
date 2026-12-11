/*
 * Staff Room video converter (classic Web Worker). Turns a video the browser cannot play (AVI, WMV,
 * FLV, MPEG, MKV with unusual codecs, ...) into an MP4 (H.264 + AAC) that every Chromebook plays.
 * Uses ffmpeg.wasm's single-thread core (GPL-2.0-or-later, https://github.com/ffmpegwasm/ffmpeg.wasm),
 * served from this site under core/ and cached by the Hub's service worker, so it works offline.
 * The file is read in place (WORKERFS), never uploaded anywhere.
 *
 * Messages in:  { type: 'convert', file: File }
 * Messages out: { type: 'stage', stage: 'loading' | 'checking' | 'converting' }
 *               { type: 'progress', ratio: 0..1 }
 *               { type: 'done', data: Uint8Array, mime: string, ext: string, how: 'copy' | 'convert' }
 *               { type: 'error', message: string }
 */
let core = null;
let logLines = [];

async function loadCore() {
  if (core) return core;
  const manifest = await (await fetch('core/manifest.json', { cache: 'no-cache' })).json();
  const coreURL = new URL('core/' + manifest.core, self.location.href).toString();
  const parts = [];
  for (const name of manifest.wasmParts) {
    const res = await fetch('core/' + name);
    if (!res.ok) throw new Error('The converter could not load (' + res.status + '). Connect once to the internet and try again.');
    parts.push(await res.blob());
  }
  const wasmURL = URL.createObjectURL(new Blob(parts, { type: 'application/wasm' }));
  importScripts(coreURL);
  core = await self.createFFmpegCore({
    mainScriptUrlOrBlob: coreURL + '#' + btoa(JSON.stringify({ wasmURL, workerURL: '' }))
  });
  core.setLogger(({ message }) => {
    logLines.push(message);
  });
  core.setProgress(({ progress }) => {
    if (progress >= 0 && progress <= 1) self.postMessage({ type: 'progress', ratio: progress });
  });
  return core;
}

function run(args) {
  core.setTimeout(-1);
  core.exec(...args);
  const ret = core.ret;
  core.reset();
  return ret;
}

/** Codecs of the first video and audio stream, read from ffmpeg's own description of the file. */
function probe(input) {
  logLines = [];
  run(['-hide_banner', '-i', input]);
  let video = null;
  let audio = null;
  for (const line of logLines) {
    const v = line.match(/Stream #\d+:\d+.*?: Video: (\w+)/);
    if (v && !video && !/attached pic/.test(line)) video = v[1];
    const a = line.match(/Stream #\d+:\d+.*?: Audio: (\w+)/);
    if (a && !audio) audio = a[1];
  }
  return { video, audio };
}

const COPY_VIDEO = ['h264', 'vp9', 'av1'];
const COPY_AUDIO = ['aac', 'mp3', 'opus'];

function convertArgs(input, info, fullConvert) {
  if (!info.video) {
    return { args: ['-i', input, '-vn', '-c:a', 'aac', '-b:a', '192k', 'out.m4a'], out: 'out.m4a', mime: 'audio/mp4', ext: 'm4a' };
  }
  const copyV = !fullConvert && COPY_VIDEO.includes(info.video);
  const copyA = !fullConvert && (!info.audio || COPY_AUDIO.includes(info.audio));
  const args = ['-i', input, '-map', '0:v:0', '-map', '0:a:0?'];
  if (copyV) args.push('-c:v', 'copy');
  else
    args.push(
      '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '23', '-pix_fmt', 'yuv420p',
      // Classroom projectors are 720p–1080p; capping the width keeps in-browser converting bearable.
      '-vf', "scale='trunc(min(1280,iw)/2)*2':-2"
    );
  if (copyA) args.push('-c:a', 'copy');
  else args.push('-c:a', 'aac', '-b:a', '160k', '-ac', '2');
  args.push('-movflags', '+faststart', 'out.mp4');
  return { args, out: 'out.mp4', mime: 'video/mp4', ext: 'mp4', copied: copyV && copyA };
}

function tidy(path) {
  try {
    core.FS.unlink(path);
  } catch {
    // not there
  }
}

self.onmessage = async ({ data }) => {
  if (!data || data.type !== 'convert') return;
  const file = data.file;
  try {
    self.postMessage({ type: 'stage', stage: 'loading' });
    await loadCore();
    try {
      core.FS.mkdir('/in');
    } catch {
      // exists
    }
    core.FS.mount(core.FS.filesystems.WORKERFS, { files: [file] }, '/in');
    const input = '/in/' + file.name;

    self.postMessage({ type: 'stage', stage: 'checking' });
    const info = probe(input);
    if (!info.video && !info.audio) throw new Error('This file has no video or sound that the converter recognises.');

    self.postMessage({ type: 'stage', stage: 'converting' });
    let plan = convertArgs(input, info, !!data.fullConvert);
    let ret = run(plan.args);
    if (ret !== 0 && plan.copied) {
      // Repackaging failed: convert the picture and sound properly instead.
      tidy(plan.out);
      plan = convertArgs(input, info, true);
      ret = run(plan.args);
    }
    if (ret !== 0) throw new Error('The converter could not read this file (it may be damaged or protected).');

    const out = core.FS.readFile(plan.out);
    tidy(plan.out);
    core.FS.unmount('/in');
    self.postMessage({ type: 'done', data: out, mime: plan.mime, ext: plan.ext, how: plan.copied ? 'copy' : 'convert' }, [out.buffer]);
  } catch (err) {
    try {
      core && core.FS.unmount('/in');
    } catch {
      // not mounted
    }
    const message = err && err.message ? err.message : String(err);
    self.postMessage({
      type: 'error',
      message: /memory|Aborted|OOM/i.test(message)
        ? 'This video is too large to convert in the browser. Try a shorter or smaller file.'
        : message
    });
  }
};
