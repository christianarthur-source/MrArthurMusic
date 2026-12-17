/**
 * Missing build files must answer 404, never the site's index.html.
 *
 * Vite puts a content hash in every file name under /assets/ (and the Hub's /Hub/assets/), and public/_headers lets
 * browsers keep those files for a year ("immutable"). With not_found_handling = "single-page-application", Cloudflare
 * answered a request for a missing file with index.html itself (the Worker never ran) and the _headers rule for the
 * folder still applied. That happens for a few seconds during every release (a page from the new build asks for a new
 * file while the old build is still being served), and the browser then kept that HTML as the "script" for a year:
 * the page stayed blank until the cache was cleared (seen 2026-12-16).
 *
 * So wrangler.jsonc now uses not_found_handling = "none": a request that matches no file comes to the Worker, which
 * does the page fallback itself here. A missing hashed file gets a 404 that nobody keeps (the next reload fetches
 * the real file); any other address gets index.html as before (the app picks the page from ?app=...).
 * Files that exist never reach the Worker, so this costs no Worker requests for normal page loads.
 */

const HASHED_DIRS = ['/assets/', '/Hub/assets/'];

/** True for a path inside a folder whose files are named by content hash (and cached for a year). */
export function isHashedAssetPath(pathname) {
  return HASHED_DIRS.some((dir) => pathname.startsWith(dir));
}

/** Serve from the static files; for a miss, 404 inside the hashed folders and index.html everywhere else. */
export async function serveAsset(request, assets) {
  const res = await assets.fetch(request);
  if (res.status !== 404) return res; // the file exists (normally served without the Worker, but harmless)
  const url = new URL(request.url);
  if (isHashedAssetPath(url.pathname)) {
    return new Response('Not found', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
  // The page fallback the "single-page-application" setting used to do: the home page's index.html, with its own
  // short cache rule. Only GET/HEAD keep their method; anything else is read as a GET of the page.
  const method = request.method === 'HEAD' ? 'HEAD' : 'GET';
  return assets.fetch(new Request(new URL('/', url), { method, headers: request.headers }));
}
