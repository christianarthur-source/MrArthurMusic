// node cloudflare/assetMiss.test.mjs
import assert from 'node:assert/strict';
import { isHashedAssetPath, serveAsset } from './assetMiss.mjs';

// a tiny fake of the ASSETS binding with not_found_handling = "none": two real files, 404 for everything else
const assets = {
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === '/assets/index-abc.js') return new Response('js', { headers: { 'Content-Type': 'text/javascript' } });
    if (pathname === '/') {
      return new Response('<!doctype html>', {
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=0, must-revalidate' },
      });
    }
    return new Response('', { status: 404 });
  },
};
const req = (path) => new Request('https://example.com' + path);
let passed = 0;
const check = async (name, fn) => { await fn(); passed++; console.log('ok  ', name); };

await check('knows which folders hold hashed files', () => {
  assert.equal(isHashedAssetPath('/assets/icons-x.js'), true);
  assert.equal(isHashedAssetPath('/Hub/assets/index-x.css'), true);
  assert.equal(isHashedAssetPath('/'), false);
  assert.equal(isHashedAssetPath('/midimusic/app.js'), false);
  assert.equal(isHashedAssetPath('/assetsfoo.js'), false);
});

await check('a missing hashed file is a 404 that nobody keeps', async () => {
  const r = await serveAsset(req('/assets/icons-gone.js'), assets);
  assert.equal(r.status, 404);
  assert.equal(r.headers.get('Cache-Control'), 'no-store');
  assert.match(r.headers.get('Content-Type'), /^text\/plain/);
});

await check('same for the Hub build folder', async () => {
  const r = await serveAsset(req('/Hub/assets/index-gone.js'), assets);
  assert.equal(r.status, 404);
});

await check('a real hashed file passes through', async () => {
  const r = await serveAsset(req('/assets/index-abc.js'), assets);
  assert.equal(r.status, 200);
  assert.equal(await r.text(), 'js');
});

await check('page addresses still get index.html (the app picks the page)', async () => {
  for (const p of ['/', '/some/route', '/?app=daw', '/midimusic/gone.js']) {
    const r = await serveAsset(req(p), assets);
    assert.equal(r.status, 200);
    assert.match(r.headers.get('Content-Type'), /^text\/html/);
    assert.equal(r.headers.get('Cache-Control'), 'public, max-age=0, must-revalidate');
  }
});

await check('a HEAD request for a page stays a HEAD', async () => {
  let seen;
  const spy = { fetch: async (r) => { seen = r.method; return assets.fetch(r); } };
  await serveAsset(new Request('https://example.com/some/route', { method: 'HEAD' }), spy);
  assert.equal(seen, 'HEAD');
});

console.log(`\n${passed} checks passed`);
