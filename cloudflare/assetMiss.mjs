/**
 * Missing build files must answer 404, never the site's index.html.
 *
 * Vite puts a content hash in every file name under /assets/ (and the Hub's /Hub/assets/), and public/_headers lets
 * browsers keep those files for a year ("immutable"). With not_found_handling = "single-page-application", a request
 * for a file that does not exist is answered with index.html instead. That happens for a few seconds during every
 * release (a page from the new build asks for a new file while the old build is still being served), and the browser
 * then kept that HTML as the "script" for a year: the page stayed blank until the cache was cleared (seen 2026-12-16).
 *
 * The Worker only runs for requests that match no file, so here a hashed-folder request is always a miss: answer 404
 * and tell browsers and Cloudflare not to keep it, so the next reload fetches the real file.
 */

const HASHED_DIRS = ['/assets/', '/Hub/assets/'];

/** True for a path inside a folder whose files are named by content hash (and cached for a year). */
export function isHashedAssetPath(pathname) {
  return HASHED_DIRS.some((dir) => pathname.startsWith(dir));
}

/** Serve from the static files, but turn the index.html fallback for a missing hashed file into a 404. */
export async function serveAsset(request, assets) {
  const res = await assets.fetch(request);
  const { pathname } = new URL(request.url);
  if (!isHashedAssetPath(pathname)) return res;
  const type = res.headers.get('Content-Type') || '';
  if (res.ok && !type.startsWith('text/html')) return res; // the real file (should not reach the Worker, but harmless)
  return new Response('Not found', {
    status: 404,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
