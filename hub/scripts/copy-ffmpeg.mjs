// Copies the in-browser video converter (ffmpeg.wasm single-thread core, GPL-2.0-or-later, from the
// pinned @ffmpeg/core devDependency) into public/ffmpeg/ so it is served from this site (school
// filters block third-party hosts) and can be cached for offline use.
// Cloudflare static assets may be at most 25 MiB each, and the .wasm is ~31 MiB, so it is split into
// parts that public/ffmpeg/convert-worker.js joins again. Runs before `vite` and `vite build`.
import { mkdirSync, readFileSync, writeFileSync, copyFileSync, rmSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const pkgDir = join(here, '..', 'node_modules', '@ffmpeg', 'core');
const { version } = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));
const src = join(pkgDir, 'dist', 'umd');
const out = join(here, '..', 'public', 'ffmpeg', 'core');
const PART_SIZE = 16 * 1024 * 1024;

const manifestPath = join(out, 'manifest.json');
if (existsSync(manifestPath)) {
  try {
    if (JSON.parse(readFileSync(manifestPath, 'utf8')).version === version) process.exit(0);
  } catch {
    // rebuild below
  }
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
copyFileSync(join(src, 'ffmpeg-core.js'), join(out, `ffmpeg-core-${version}.js`));
const wasm = readFileSync(join(src, 'ffmpeg-core.wasm'));
const parts = [];
for (let i = 0, n = 0; i < wasm.length; i += PART_SIZE, n++) {
  const name = `ffmpeg-core-${version}.wasm.part${n}`;
  writeFileSync(join(out, name), wasm.subarray(i, i + PART_SIZE));
  parts.push(name);
}
writeFileSync(
  manifestPath,
  JSON.stringify({ version, core: `ffmpeg-core-${version}.js`, wasmParts: parts, wasmBytes: wasm.length }, null, 2)
);
console.log(`ffmpeg core ${version}: ${parts.length} wasm parts -> public/ffmpeg/core/`);
