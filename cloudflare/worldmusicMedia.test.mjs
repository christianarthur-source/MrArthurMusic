// node cloudflare/worldmusicMedia.test.mjs
import assert from 'node:assert/strict';
import { handleWorldMusicMedia } from './worldmusicMedia.mjs';

// a tiny fake of the R2 bucket: one 10-byte file, with Range and ETag handling like R2
const DATA = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
const bucket = {
  async get(key, opts = {}) {
    if (key !== 'media/thailand/a.mp3') return null;
    const base = { size: 10, httpEtag: '"abc"', writeHttpMetadata(h) { h.set('Content-Type', 'audio/mpeg'); } };
    if (opts.onlyIf?.get('If-None-Match') === '"abc"') return base; // no body: precondition says "not modified"
    const rg = opts.range?.get('Range');
    if (rg) {
      const m = rg.match(/bytes=(\d*)-(\d*)/);
      if (m[1] === '') return { ...base, body: new Blob([DATA.slice(10 - +m[2])]).stream(), range: { suffix: +m[2] } };
      const offset = +m[1], end = m[2] === '' ? 9 : +m[2];
      return { ...base, body: new Blob([DATA.slice(offset, end + 1)]).stream(), range: { offset, length: end - offset + 1 } };
    }
    return { ...base, body: new Blob([DATA]).stream(), range: { offset: 0, length: 10 } }; // like R2: a range even when none was asked for
  },
};
const env = { WM_MEDIA: bucket };
const req = (path, init) => new Request('https://example.com' + path, init);
let passed = 0;
const check = async (name, fn) => { await fn(); passed++; console.log('ok  ', name); };

await check('serves a file with type, etag and a week of caching', async () => {
  const r = await handleWorldMusicMedia(req('/worldmusic/media/thailand/a.mp3'), env);
  assert.equal(r.status, 200); // not 206: no Range header was sent
  assert.equal(r.headers.get('Content-Type'), 'audio/mpeg');
  assert.equal(r.headers.get('ETag'), '"abc"');
  assert.equal(r.headers.get('Accept-Ranges'), 'bytes');
  assert.match(r.headers.get('Cache-Control'), /max-age=604800/);
  assert.equal(r.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal((await r.arrayBuffer()).byteLength, 10);
});
await check('range request gives 206 and Content-Range', async () => {
  const r = await handleWorldMusicMedia(req('/worldmusic/media/thailand/a.mp3', { headers: { Range: 'bytes=2-5' } }), env);
  assert.equal(r.status, 206);
  assert.equal(r.headers.get('Content-Range'), 'bytes 2-5/10');
  assert.deepEqual([...new Uint8Array(await r.arrayBuffer())], [2, 3, 4, 5]);
});
await check('open-ended and suffix ranges', async () => {
  const a = await handleWorldMusicMedia(req('/worldmusic/media/thailand/a.mp3', { headers: { Range: 'bytes=7-' } }), env);
  assert.equal(a.headers.get('Content-Range'), 'bytes 7-9/10');
  const b = await handleWorldMusicMedia(req('/worldmusic/media/thailand/a.mp3', { headers: { Range: 'bytes=-3' } }), env);
  assert.equal(b.headers.get('Content-Range'), 'bytes 7-9/10');
});
await check('If-None-Match gives 304', async () => {
  const r = await handleWorldMusicMedia(req('/worldmusic/media/thailand/a.mp3', { headers: { 'If-None-Match': '"abc"' } }), env);
  assert.equal(r.status, 304);
});
await check('HEAD has no body', async () => {
  const r = await handleWorldMusicMedia(req('/worldmusic/media/thailand/a.mp3', { method: 'HEAD' }), env);
  assert.equal(r.status, 200);
  assert.equal((await r.arrayBuffer()).byteLength, 0);
});
await check('missing file is 404', async () => {
  assert.equal((await handleWorldMusicMedia(req('/worldmusic/media/thailand/nope.mp3'), env)).status, 404);
});
await check('path tricks and non-media keys are 404', async () => {
  for (const p of ['/worldmusic/media/../secret', '/worldmusic/media/%2e%2e/x', '/worldmusic/data/index.json', '/worldmusic/media//thailand/a.mp3', '/worldmusic/media/a%5Cb']) {
    assert.equal((await handleWorldMusicMedia(req(p), env)).status, 404, p);
  }
});
await check('writes are refused', async () => {
  for (const method of ['POST', 'PUT', 'DELETE']) {
    const r = await handleWorldMusicMedia(req('/worldmusic/media/thailand/a.mp3', { method }), env);
    assert.equal(r.status, 405);
  }
});
await check('missing binding answers 503, not a crash', async () => {
  assert.equal((await handleWorldMusicMedia(req('/worldmusic/media/thailand/a.mp3'), {})).status, 503);
});
console.log(passed === 9 ? 'ALL PASSED' : `only ${passed} passed`);
