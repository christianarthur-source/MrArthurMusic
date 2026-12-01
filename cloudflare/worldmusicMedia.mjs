/**
 * World Music Map media: serves the photos, recordings and videos of /worldmusic/ from the R2 bucket
 * "worldmusic-media" (binding WM_MEDIA), at the same address the pages use:
 *   GET /worldmusic/media/<place>/<file>  ->  R2 object  media/<place>/<file>
 * Same address as the site, so school web filters see ordinary files from mrarthurmusic.com.
 * Supports Range requests (needed to seek in audio and video) and conditional requests (ETag).
 * Read-only: nothing here can write to the bucket.
 */
const TYPES = { webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', mp4: 'video/mp4' };
const PREFIX = '/worldmusic/';

export async function handleWorldMusicMedia(request, env) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  if (!env.WM_MEDIA) return new Response('Media storage is not connected', { status: 503 });
  const url = new URL(request.url);
  let key;
  try { key = decodeURIComponent(url.pathname.slice(PREFIX.length)); } catch { return new Response('Bad request', { status: 400 }); }
  // only files under media/, no path tricks
  if (!key.startsWith('media/') || key.includes('..') || key.includes('\\') || key.includes('//') || key.length > 200) {
    return new Response('Not found', { status: 404 });
  }
  const object = await env.WM_MEDIA.get(key, { range: request.headers, onlyIf: request.headers });
  if (!object) return new Response('Not found', { status: 404 });

  const headers = new Headers();
  if (typeof object.writeHttpMetadata === 'function') object.writeHttpMetadata(headers);
  const ext = key.split('.').pop().toLowerCase();
  if (!headers.get('Content-Type')) headers.set('Content-Type', TYPES[ext] || 'application/octet-stream');
  if (object.httpEtag) headers.set('ETag', object.httpEtag);
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Cache-Control', 'public, max-age=604800'); // a week: the browser keeps files, so repeat visits cost no requests
  headers.set('X-Content-Type-Options', 'nosniff');

  // R2 answers a failed "If-None-Match" etc. with an object that has no body
  if (!('body' in object) || object.body === undefined) return new Response(null, { status: 304, headers });

  let status = 200;
  // R2 reports a range even for a whole-file request; only a request that asked for a Range gets 206
  if (object.range && request.headers.has('Range')) {
    const size = object.size;
    let start, end;
    if (object.range.suffix !== undefined) { start = Math.max(0, size - object.range.suffix); end = size - 1; }
    else { start = object.range.offset || 0; end = object.range.length !== undefined ? start + object.range.length - 1 : size - 1; }
    headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
    headers.set('Content-Length', String(end - start + 1));
    status = 206;
  } else {
    headers.set('Content-Length', String(object.size));
  }
  return new Response(request.method === 'HEAD' ? null : object.body, { status, headers });
}
