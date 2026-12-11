/**
 * My Videos: video (and audio) files from this computer, kept in this browser's IndexedDB so they
 * play with no internet and when YouTube is blocked. Files stay on the device they were added on:
 * they are not part of Hub cloud sync (playlists only remember their title, so a local video in a
 * playlist shows as "on another device" elsewhere).
 *
 * Formats the browser plays itself (MP4, WebM, MOV, M4V, OGV, most MKV, MP3/M4A/WAV...) are stored
 * as they are. Others (AVI, WMV, FLV, MPEG, 3GP, TS...) are converted to MP4 on this device by
 * ffmpeg.wasm (public/ffmpeg/convert-worker.js); nothing is uploaded.
 */

const DB_NAME = 'mth-video-library';
const STORE = 'videos';

export interface LocalVideo {
  id: string;
  title: string;
  /** Original file name, e.g. "Recorder BAG.avi" */
  fileName: string;
  /** Upper-case extension of the original, e.g. "AVI" */
  fileType: string;
  size: number;
  /** Seconds; 0 when unknown */
  duration: number;
  /** Small JPEG data URL, '' for sound-only files */
  thumbnail: string;
  audioOnly: boolean;
  /** True when the Hub converted the file to MP4 */
  converted: boolean;
  addedAt: number;
  blob: Blob;
}

/** What the file picker accepts. Anything else a user drops is still tried. */
export const VIDEO_ACCEPT = [
  'video/*',
  'audio/*',
  '.mp4', '.m4v', '.mov', '.webm', '.mkv', '.ogv', '.ogg', '.avi', '.wmv', '.asf', '.flv', '.f4v',
  '.mpg', '.mpeg', '.m2v', '.vob', '.ts', '.mts', '.m2ts', '.3gp', '.3g2', '.divx', '.xvid', '.dv',
  '.mxf', '.rm', '.rmvb', '.mp3', '.m4a', '.wav', '.aac', '.flac', '.opus', '.wma', '.aiff'
].join(',');

const AUDIO_EXT = ['mp3', 'm4a', 'wav', 'aac', 'flac', 'opus', 'oga', 'wma', 'aiff', 'aif'];

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    dbPromise.catch(() => {
      dbPromise = null;
    });
  }
  return dbPromise;
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = action(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Saving the video was cancelled.'));
  });
}

/** Videos that could not be stored (device full) still play until the page is closed. */
const sessionOnly = new Map<string, LocalVideo>();

export async function listVideos(): Promise<LocalVideo[]> {
  let stored: LocalVideo[] = [];
  try {
    stored = await run<LocalVideo[]>('readonly', (s) => s.getAll() as IDBRequest<LocalVideo[]>);
  } catch {
    // IndexedDB blocked (private window): only this visit's videos
  }
  return [...stored, ...sessionOnly.values()].sort((a, b) => a.addedAt - b.addedAt);
}

export async function getVideo(id: string): Promise<LocalVideo | undefined> {
  if (sessionOnly.has(id)) return sessionOnly.get(id);
  try {
    return await run<LocalVideo | undefined>('readonly', (s) => s.get(id) as IDBRequest<LocalVideo | undefined>);
  } catch {
    return undefined;
  }
}

/** Stores the video; returns false when the device had no room and it is kept for this visit only. */
export async function saveVideo(video: LocalVideo): Promise<boolean> {
  navigator.storage?.persist?.().catch(() => {});
  try {
    await run('readwrite', (s) => s.put(video));
    sessionOnly.delete(video.id);
    return true;
  } catch {
    sessionOnly.set(video.id, video);
    return false;
  }
}

export async function renameVideo(id: string, title: string): Promise<void> {
  const v = await getVideo(id);
  if (!v) return;
  const next = { ...v, title };
  if (sessionOnly.has(id)) sessionOnly.set(id, next);
  else await run('readwrite', (s) => s.put(next));
}

export async function removeVideo(id: string): Promise<void> {
  sessionOnly.delete(id);
  await run('readwrite', (s) => s.delete(id)).catch(() => {});
}

export const newVideoId = () => `vid-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

export const extOf = (name: string) => (name.includes('.') ? name.split('.').pop()!.toLowerCase() : '');
export const titleOf = (name: string) => name.replace(/\.[^/.]+$/, '').replace(/[_]+/g, ' ').trim() || 'Untitled video';

export interface PlayCheck {
  playable: boolean;
  duration: number;
  thumbnail: string;
  audioOnly: boolean;
}

/**
 * Asks the browser to open the file: playable if it reads the metadata and (for a video) shows a
 * picture. Also grabs a thumbnail. Chrome can still miss the sound of some files (e.g. AC-3 audio);
 * the screen offers "Convert" by hand for those.
 */
export function checkPlayable(blob: Blob, fileName: string): Promise<PlayCheck> {
  const audioFile = blob.type.startsWith('audio/') || AUDIO_EXT.includes(extOf(fileName));
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const video = document.createElement('video');
    video.muted = true;
    video.preload = 'metadata';
    video.playsInline = true;
    let finished = false;
    const finish = (result: PlayCheck) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      resolve(result);
    };
    const timer = setTimeout(() => finish({ playable: false, duration: 0, thumbnail: '', audioOnly: audioFile }), 15000);
    video.onerror = () => finish({ playable: false, duration: 0, thumbnail: '', audioOnly: audioFile });
    video.onloadedmetadata = () => {
      const duration = Number.isFinite(video.duration) ? video.duration : 0;
      if (!video.videoWidth) {
        // No picture: fine for a sound file, a problem for a video file.
        finish({ playable: audioFile, duration, thumbnail: '', audioOnly: true });
        return;
      }
      video.currentTime = duration ? Math.min(duration * 0.1, 5) : 0;
    };
    video.onseeked = () => {
      let thumbnail = '';
      try {
        const canvas = document.createElement('canvas');
        const w = 320;
        canvas.width = w;
        canvas.height = Math.round((w * video.videoHeight) / video.videoWidth) || 180;
        canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height);
        thumbnail = canvas.toDataURL('image/jpeg', 0.7);
      } catch {
        // thumbnail is optional
      }
      finish({
        playable: true,
        duration: Number.isFinite(video.duration) ? video.duration : 0,
        thumbnail,
        audioOnly: false
      });
    };
    video.src = url;
  });
}

export type ConvertStage = 'loading' | 'checking' | 'converting';

export interface ConvertJob {
  promise: Promise<{ blob: Blob; ext: string }>;
  cancel: () => void;
}

/** Converts a file to MP4 in a worker (see public/ffmpeg/convert-worker.js). */
export function convertVideo(
  file: File,
  onStage: (stage: ConvertStage) => void,
  onProgress: (ratio: number) => void,
  fullConvert = false
): ConvertJob {
  const worker = new Worker(`${import.meta.env.BASE_URL}ffmpeg/convert-worker.js`);
  let reject: (e: Error) => void = () => {};
  const promise = new Promise<{ blob: Blob; ext: string }>((resolve, rej) => {
    reject = rej;
    worker.onmessage = ({ data }) => {
      if (data.type === 'stage') onStage(data.stage);
      else if (data.type === 'progress') onProgress(data.ratio);
      else if (data.type === 'done') {
        worker.terminate();
        resolve({ blob: new Blob([data.data], { type: data.mime }), ext: data.ext });
      } else if (data.type === 'error') {
        worker.terminate();
        rej(new Error(data.message));
      }
    };
    worker.onerror = (e) => {
      worker.terminate();
      rej(new Error(e.message || 'The converter stopped unexpectedly.'));
    };
    worker.postMessage({ type: 'convert', file, fullConvert });
  });
  return {
    promise,
    cancel: () => {
      worker.terminate();
      reject(new Error('cancelled'));
    }
  };
}

/** Downloads the converter's files once so converting also works offline (the service worker keeps them). */
export async function prepareConverterOffline(): Promise<void> {
  const base = `${import.meta.env.BASE_URL}ffmpeg/`;
  const manifest = await (await fetch(`${base}core/manifest.json`, { cache: 'no-cache' })).json();
  const files = [`${base}convert-worker.js`, `${base}core/${manifest.core}`, ...manifest.wasmParts.map((p: string) => `${base}core/${p}`)];
  for (const f of files) {
    const res = await fetch(f);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    await res.arrayBuffer();
  }
}

export const formatBytes = (n: number) =>
  n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${Math.round(n / 1e6)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`;

export const LOCAL_PREFIX = 'local:';
export const isLocalId = (youtubeId: string) => youtubeId.startsWith(LOCAL_PREFIX);
export const localIdOf = (youtubeId: string) => youtubeId.slice(LOCAL_PREFIX.length);
