// World Music Map: a zoomable world map with places to visit, place pages and the "Play it!" player.
// Plain JS, no build step. Content lives in data/*.json; every media file has a credit (see tools/check.mjs).

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const state = { index: null, places: new Map(), svg: null, vb: null, full: null };

// ---------------------------------------------------------------- credits

/** The small credit line under every photo, sound and video. */
function creditLine(c, kind = 'Photo') {
  if (!c) return '';
  const parts = [`${esc(c.kind || kind)}: ${esc(c.by)}`];
  if (c.licence) parts.push(c.licenceUrl ? `<a href="${esc(c.licenceUrl)}" target="_blank" rel="noopener">${esc(c.licence)}</a>` : esc(c.licence));
  if (c.source) parts.push(`<a href="${esc(c.source)}" target="_blank" rel="noopener">source</a>`);
  if (c.note) parts.push(esc(c.note));
  return `<p class="credit">${parts.join(' · ')}</p>`;
}

// ---------------------------------------------------------------- map

async function setUpMap() {
  const stage = $('#mapStage');
  stage.innerHTML = await (await fetch('map.svg')).text();
  const svg = stage.querySelector('svg');
  state.svg = svg;
  const [, , W, H] = svg.getAttribute('viewBox').split(/\s+/).map(Number);
  state.full = { x: 0, y: 0, w: W, h: H };
  measureScreen();
  state.vb = startView();
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  svg.setAttribute('tabindex', '-1'); // the map itself is not a Tab stop; the pins are
  svg.setAttribute('role', 'group');
  svg.setAttribute('aria-label', 'World map. Each glowing place is a link: press Tab to move between them, Enter to visit.');

  // pins
  const NS = 'http://www.w3.org/2000/svg';
  const defs = document.createElementNS(NS, 'defs');
  svg.prepend(defs);
  const pinLayer = document.createElementNS(NS, 'g');
  pinLayer.setAttribute('class', 'pins');
  svg.append(pinLayer);
  const live = new Set(state.index.places.map((p) => p.id));
  // only places that have a page are gold and clickable
  for (const el of svg.querySelectorAll('[data-place]')) {
    if (!live.has(el.dataset.place)) { el.classList.remove('stop'); el.removeAttribute('data-place'); }
  }
  for (const p of state.index.places) {
    const clip = document.createElementNS(NS, 'clipPath');
    clip.id = `clip-${p.id}`;
    clip.innerHTML = '<circle r="26"/>';
    defs.append(clip);
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', `pin lab-${p.label}`);
    // each pin is a real keyboard stop (Tab / Shift+Tab, Enter or Space to visit)
    g.setAttribute('tabindex', '0');
    g.setAttribute('role', 'link');
    g.setAttribute('aria-label', `${p.name}: ${p.tagline}`);
    g.dataset.place = p.id;
    g.dataset.group = p.group;
    g.dataset.x = p.x;
    g.dataset.y = p.y;
    g.innerHTML = `
      <circle class="focus-ring" r="37"/>
      <circle class="pulse small" r="12"/>
      <circle class="dot" r="9"/>
      <g class="thumb">
        <circle class="pulse big" r="30"/>
        <circle class="ring" r="30"/>
        <image href="${esc(p.thumb)}" x="-26" y="-26" width="52" height="52" preserveAspectRatio="xMidYMid slice" clip-path="url(#clip-${p.id})"/>
      </g>
      <text class="pin-label">${esc(p.name)}</text>`;
    pinLayer.append(g);
  }
  // Picture layers for the map styles. Each file is fetched only when a style that needs it is chosen (see LAYERS).
  // 'under' layers sit below the country shapes (Terrain and Night show them through see-through countries);
  // the 'shade' layer sits above the continent colours and only adds soft relief shading.
  const addLayer = (cls, under) => {
    const im = document.createElementNS(NS, 'image');
    im.setAttribute('class', cls);
    im.setAttribute('x', 0); im.setAttribute('y', 0);
    im.setAttribute('width', state.full.w); im.setAttribute('height', state.full.h);
    im.setAttribute('preserveAspectRatio', 'none');
    if (under) svg.insertBefore(im, svg.querySelector('.land')); else svg.insertBefore(im, pinLayer);
  };
  addLayer('relief', true);
  addLayer('lights', true);
  addLayer('shade', false);
  // Sharp detail tiles for Terrain and Night: slots are created empty; updateDetail() gives a tile its picture only when you
  // have zoomed in close enough and that tile is in view (the soft full-world picture stays underneath).
  const D = state.index.detail;
  if (D) {
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', 'detail');
    svg.insertBefore(g, svg.querySelector('.land'));
    const tw = state.full.w / D.cols, th = state.full.h / D.rows;
    for (const [layer, ids] of Object.entries(D.tiles)) {
      for (const id of ids) {
        const [c, r] = id.split('-').map(Number);
        const im = document.createElementNS(NS, 'image');
        im.setAttribute('class', `dt dt-${layer}`);
        im.dataset.layer = layer;
        im.dataset.id = id;
        im.setAttribute('x', c * tw); im.setAttribute('y', r * th);
        im.setAttribute('width', tw + 0.6); im.setAttribute('height', th + 0.6); // a hair of overlap hides seams between tiles
        im.setAttribute('preserveAspectRatio', 'none');
        im.style.opacity = 0;
        im.addEventListener('load', () => { im.style.opacity = 1; }); // fades in once its picture has arrived
        g.append(im);
      }
    }
  }
  // countries that have a page are drawn last so their outline is never covered by a neighbour
  for (const el of svg.querySelectorAll('.c.stop')) el.parentNode.append(el);
  // a calm palette for the "Countries" style: neighbours usually get different colours
  const hue = (iso) => [...iso].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) % 7, 3);
  for (const c of svg.querySelectorAll('.c')) c.classList.add(`pc${hue(c.dataset.iso || '')}`);
  setMapStyle(readStyle());
  $('#mapStyle').onchange = (e) => setMapStyle(e.target.value, true);
  applyViewBox();
  wireMapInput();
  addEventListener('resize', () => { const tall = state.A < 1.2; measureScreen(); state.vb = (state.A < 1.2) !== tall ? startView() : clampVb(state.vb); applyViewBox(); });
}

/** The map fills the screen under the top bar, so its shape (aspect) is the window's. */
function measureScreen() {
  const bar = $('.suite-header');
  const top = bar ? Math.round(bar.getBoundingClientRect().bottom) : 40;
  document.documentElement.style.setProperty('--hdr', `${top}px`);
  state.A = Math.max(0.2, innerWidth / Math.max(200, innerHeight - top)); // never 0: a collapsed window made the view height Infinity
}
/** The whole world, centred, with ocean around it if the screen is a different shape. */
function fitView() {
  const F = state.full;
  const w = Math.max(F.w, F.h * state.A);
  const h = w / state.A;
  return { x: (F.w - w) / 2, y: (F.h - h) / 2, w, h };
}
/** Wide screens start on the whole world; tall phone screens start closer, on Africa, Europe and Asia. */
function startView() {
  if (state.A >= 1.2) return fitView();
  const w = state.full.w * 0.45;
  return clampVb({ x: 1130 - w / 2, y: 0, w, h: w / state.A });
}

const MAP_STYLES = ['continents', 'political', 'terrain', 'night'];
// which picture each style needs: [layer class, file]. Colours by continent: a ~0.2 MB shading picture; Terrain and Night: NASA pictures.
const LAYERS = { continents: ['.shade', 'relief-shade.webp'], terrain: ['.relief', 'terrain.webp'], night: ['.lights', 'night.webp'] };
// Default style: Colours by continent. It teaches the continents, keeps every glowing pin readable, and needs only a small
// (~0.2 MB) shading picture. Terrain and Night are ~1 MB pictures (a lot on a school Chromebook or slow Wi-Fi), so each loads only when a visitor picks it.
function readStyle() {
  try { const v = localStorage.getItem('wm-map-style'); if (MAP_STYLES.includes(v)) return v; } catch {}
  return 'continents';
}
function setMapStyle(name, save) {
  if (!MAP_STYLES.includes(name)) name = 'continents';
  $('#mapWrap').dataset.style = name;
  $('#mapStyle').value = name;
  updateDetail();
  const layer = LAYERS[name];
  if (layer) { const im = state.svg.querySelector(layer[0]); if (im && !im.getAttribute('href')) im.setAttribute('href', layer[1]); }
  if (save) { try { localStorage.setItem('wm-map-style', name); } catch {} }
}

/** How many degrees of longitude one screen pixel covers is 1 / pxPerDeg; the soft world picture has about 10 pixels per degree. */
const MAP_UNITS_PER_DEGREE = 1972.4 / 360;
const DETAIL_MIN_PX_PER_DEG = 9; // load the sharp tiles once the screen needs about as much detail as the soft picture has (about 10)
function updateDetail() {
  const D = state.index.detail;
  if (!D || !state.svg || !state.vb) return;
  const layer = $('#mapWrap').dataset.style;
  if (!D.tiles[layer]) return;
  const v = state.vb;
  const pxPerDeg = (state.svg.getBoundingClientRect().width / v.w) * MAP_UNITS_PER_DEGREE * (window.devicePixelRatio || 1);
  if (pxPerDeg < DETAIL_MIN_PX_PER_DEG) return;
  const tw = state.full.w / D.cols, th = state.full.h / D.rows;
  const m = Math.max(v.w, v.h) * 0.15; // also fetch the tiles just outside the view, so panning does not show soft land
  for (const im of state.svg.querySelectorAll(`.dt-${layer}:not([href])`)) {
    const x = +im.getAttribute('x'), y = +im.getAttribute('y');
    if (x + tw < v.x - m || x > v.x + v.w + m || y + th < v.y - m || y > v.y + v.h + m) continue;
    im.setAttribute('href', `detail/${layer}-${im.dataset.id}.webp`);
  }
}

function applyViewBox() {
  const { x, y, w, h } = state.vb;
  state.svg.setAttribute('viewBox', `${x} ${y} ${w} ${h}`);
  // Pins keep the same size ON SCREEN whatever the zoom: w / screenW is how many map units one screen pixel covers.
  // (The old floor of 0.5 made pins grow once you zoomed in close, so the photo pins covered the map.)
  // Zoomed in, the photo pins are drawn a little smaller (0.72) so they never hide the places around them.
  const screenW = state.svg.getBoundingClientRect().width || 1000;
  const zoomed = state.full.w / w >= 2.6;
  const k = Math.min(1.6, Math.max(0.05, (w / screenW) * (zoomed ? 0.72 : 1))) * (screenW < 600 ? 0.8 : 1);
  for (const g of state.svg.querySelectorAll('.pin')) g.setAttribute('transform', `translate(${g.dataset.x} ${g.dataset.y}) scale(${k})`);
  state.svg.classList.toggle('zoomed', zoomed);
  updateDetail();
  state.svg.style.setProperty('--stroke', `${(0.6 * w) / state.full.w}px`);
}

function clampVb(vb) {
  const F = state.full;
  const w = Math.min(Math.max(F.w, F.h * state.A), Math.max(F.w / 10, vb.w));
  const h = w / state.A;
  // if the view is bigger than the map in one direction, keep the map centred in that direction
  const x = w >= F.w ? (F.w - w) / 2 : Math.min(F.w - w, Math.max(0, vb.x));
  const y = h >= F.h ? (F.h - h) / 2 : Math.min(F.h - h, Math.max(0, vb.y));
  return { x, y, w, h };
}

/** Zoom by factor around a point given in map coordinates. */
function zoomAt(factor, mx, my) {
  const v = state.vb;
  const w = v.w / factor;
  const h = v.h / factor;
  state.vb = clampVb({ x: mx - ((mx - v.x) * w) / v.w, y: my - ((my - v.y) * h) / v.h, w, h });
  applyViewBox();
}

function toMap(clientX, clientY) {
  const pt = state.svg.createSVGPoint();
  pt.x = clientX;
  pt.y = clientY;
  const p = pt.matrixTransform(state.svg.getScreenCTM().inverse());
  return [p.x, p.y];
}

let flying = 0;
function flyTo(target, ms = 650) {
  return new Promise((resolve) => {
    cancelAnimationFrame(flying);
    const from = { ...state.vb };
    const to = clampVb(target);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { state.vb = to; applyViewBox(); return resolve(); }
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / ms);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      state.vb = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, w: from.w + (to.w - from.w) * e, h: from.h + (to.h - from.h) * e };
      applyViewBox();
      if (k < 1) flying = requestAnimationFrame(step);
      else resolve();
    };
    flying = requestAnimationFrame(step);
  });
}

function wireMapInput() {
  const svg = state.svg;
  const tip = $('#mapTip');
  const pointers = new Map();
  let moved = 0;
  let lastPinch = 0;

  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    const [mx, my] = toMap(e.clientX, e.clientY);
    zoomAt(e.deltaY < 0 ? 1.2 : 1 / 1.2, mx, my);
  }, { passive: false });

  svg.addEventListener('pointerdown', (e) => {
    $('#mapHint').classList.add('gone');
    svg.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved = 0;
    lastPinch = 0;
  });
  svg.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) {
      // hover tooltip (mouse only)
      const el = e.target.closest('[data-place]');
      if (el && e.pointerType === 'mouse') {
        const p = state.index.places.find((q) => q.id === el.dataset.place);
        tip.hidden = !p;
        if (p && tip.dataset.id !== p.id) {
          tip.dataset.id = p.id;
          tip.innerHTML = `<img src="${esc(p.thumb)}" alt=""><span><b>${esc(p.name)}</b><small>${esc(p.tagline)}</small></span>`;
        }
        const r = $('#mapWrap').getBoundingClientRect();
        const tx = e.clientX - r.left;
        const ty = e.clientY - r.top;
        tip.style.left = `${tx + 18 + tip.offsetWidth > r.width ? tx - 18 - tip.offsetWidth : tx + 18}px`;
        tip.style.top = `${Math.min(ty + 18, r.height - tip.offsetHeight - 8)}px`;
      } else tip.hidden = true;
      return;
    }
    const prev = pointers.get(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      const k = state.vb.w / svg.getBoundingClientRect().width;
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      moved += Math.abs(dx) + Math.abs(dy);
      state.vb = clampVb({ ...state.vb, x: state.vb.x - dx * k, y: state.vb.y - dy * k });
      applyViewBox();
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (lastPinch) {
        const [mx, my] = toMap((a.x + b.x) / 2, (a.y + b.y) / 2);
        zoomAt(d / lastPinch, mx, my);
      }
      lastPinch = d;
      moved += 10;
    }
  });
  const up = (e) => {
    const wasTap = pointers.size === 1 && moved < 6;
    pointers.delete(e.pointerId);
    if (pointers.size < 2) lastPinch = 0;
    if (wasTap && e.type === 'pointerup') {
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-place]');
      if (el) location.hash = `#/place/${el.dataset.place}`;
    }
  };
  svg.addEventListener('pointerup', up);
  svg.addEventListener('pointercancel', up);
  svg.addEventListener('pointerleave', () => { tip.hidden = true; });

  // keyboard: Enter or Space visits the focused pin; focusing a pin that is off screen brings it into view
  svg.addEventListener('keydown', (e) => {
    const pin = e.target.closest?.('.pin');
    if (pin && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); location.hash = `#/place/${pin.dataset.place}`; }
  });
  svg.addEventListener('focusin', (e) => {
    const pin = e.target.closest?.('.pin');
    if (!pin || !pin.matches(':focus-visible')) return; // a mouse click must not move the map under the pointer
    $('#mapHint').classList.add('gone');
    const px = +pin.dataset.x;
    const py = +pin.dataset.y;
    const v = state.vb;
    const mx = v.w * 0.08;
    const my = v.h * 0.08;
    if (px < v.x + mx || px > v.x + v.w - mx || py < v.y + my || py > v.y + v.h - my) {
      state.vb = clampVb({ ...v, x: px - v.w / 2, y: py - v.h / 2 });
      applyViewBox();
    }
  });
  $('#skipPins').onclick = () => $('#mapStyle').focus();

  const centre = () => [state.vb.x + state.vb.w / 2, state.vb.y + state.vb.h / 2];
  $('#zoomIn').onclick = () => zoomAt(1.5, ...centre());
  $('#zoomOut').onclick = () => zoomAt(1 / 1.5, ...centre());
  $('#zoomReset').onclick = () => flyTo(fitView(), 500);
}

function renderPlaceList() {
  // The pins are the keyboard and screen-reader menu now (tabindex, role=link, aria-label), so this
  // second copy of the list stays in the page source only: <nav inert> keeps it out of Tab order and out of screen readers.
  $('#placeList').innerHTML = state.index.places.map((p) => `<li><a href="#/place/${p.id}">${esc(p.name)}: ${esc(p.tagline)}</a></li>`).join('');
}

// ---------------------------------------------------------------- place page

async function loadPlace(id) {
  if (!state.places.has(id)) {
    const res = await fetch(`data/${id}.json`);
    if (!res.ok) throw new Error(`no place ${id}`);
    state.places.set(id, await res.json());
  }
  return state.places.get(id);
}

function figure(img, cls = '') {
  return `<figure class="${cls}">
    <img src="${esc(img.src)}" alt="${esc(img.alt)}" loading="lazy" decoding="async"${img.fit ? ` class="${esc(img.fit)}"` : ''}${img.pos ? ` style="object-position:${esc(img.pos)}"` : ''} ${img.w ? `width="${img.w}" height="${img.h}"` : ''}>
    ${img.caption ? `<figcaption>${esc(img.caption)}</figcaption>` : ''}
    ${creditLine(img.credit, 'Photo')}
  </figure>`;
}

/** A section with only one or two cards gets a class so it is laid out on purpose (see .few in style.css). */
const few = (list) => ((list || []).length <= 2 ? ` few n${(list || []).length}` : '');

function renderPlace(p) {
  const listen = (p.listen || []).map((t) => `
    <li class="card track">
      <div class="track-head">
        ${t.img ? `<img class="track-img" src="${esc(t.img.src)}" alt="${esc(t.img.alt)}" loading="lazy">` : ''}
        <div><h3>${esc(t.title)}</h3>
        <p class="meta">${esc(t.performer)}${t.instrument ? ` · ${esc(t.instrument)}` : ''}</p></div>
      </div>
      <audio controls preload="none" src="${esc(t.src)}"></audio>
      ${t.listenFor ? `<p class="listen-for"><b>Listen for:</b> ${esc(t.listenFor)}</p>` : ''}
      ${creditLine(t.credit, 'Recording')}
      ${t.img ? creditLine(t.img.credit, 'Picture') : ''}
    </li>`).join('');

  const ar = p.artist;
  const artist = ar ? `
    <div class="artist-card card">
      <h3>${esc(ar.name)}</h3>
      <p class="meta">${esc(ar.line)}</p>
      <p>${esc(ar.bio)}</p>
      <ul class="am-list">${ar.tracks.map((t) => `
        <li class="am-track">
          <div class="am-title"><b>${esc(t.title)}</b> <span class="muted">${esc(t.album)}</span></div>
          <button type="button" class="play-btn am-load" data-coll="${esc(t.coll)}" data-track="${esc(t.track)}" data-title="${esc(t.title)}">▶ Load player</button>
          <a class="am-open" href="https://music.apple.com/us/album/${esc(t.coll)}?i=${esc(t.track)}" target="_blank" rel="noopener">Open in Apple Music</a>
        </li>`).join('')}
      </ul>
      <p class="muted am-note">Players come from Apple Music and load only when you press the button. Without an Apple Music login you hear a short preview (about 30 seconds). If your school blocks it, the player will not show.</p>
    </div>` : '';

  const watch = (p.watch || []).map((v) => `
    <li class="card video">
      <h3>${esc(v.title)}</h3>
      <video controls preload="none" playsinline ${v.poster ? `poster="${esc(v.poster)}"` : ''} src="${esc(v.src)}"></video>
      ${v.watchFor ? `<p class="listen-for"><b>Watch for:</b> ${esc(v.watchFor)}</p>` : ''}
      ${creditLine(v.credit, 'Video')}
    </li>`).join('');

  const instruments = (p.instruments || []).map((i) => `
    <li class="card instrument">
      ${figure(i.img)}
      <div class="body">
        <h3>${esc(i.name)}${i.local ? ` <span class="local">${esc(i.local)}</span>` : ''}</h3>
        <p class="family">${esc(i.family)}</p>
        <p>${esc(i.text)}</p>
        ${i.play ? `<button type="button" class="play-btn" data-play="${esc(i.play)}">▶ Play it!</button>` : ''}
      </div>
    </li>`).join('');

  const arts = (p.arts || []).map((a) => `
    <li class="card art">
      ${figure(a.img)}
      <div class="body"><h3>${esc(a.name)}</h3><p>${esc(a.text)}</p></div>
    </li>`).join('');

  const people = (p.people || []).map((m) => `
    <li class="card person">
      ${m.img ? figure(m.img, 'portrait') : `<div class="portrait none" aria-hidden="true">${esc(m.name.split(' ').map((w) => w[0]).slice(0, 2).join(''))}</div>`}
      <div class="body">
        <h3>${esc(m.name)}</h3>
        <p class="meta">${esc(m.role)}${m.years ? ` · ${esc(m.years)}` : ''}</p>
        <p>${esc(m.text)}</p>
      </div>
    </li>`).join('');

  const facts = (p.facts || []).map((f) => `<li>${esc(f)}</li>`).join('');
  const sources = (p.sources || []).map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)}</a></li>`).join('');
  const more = (p.more || []).map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)}</a>${s.note ? ` <span class="muted">${esc(s.note)}</span>` : ''}</li>`).join('');

  return `
    <nav class="back"><a href="#/" class="back-link">← Back to the map</a></nav>
    <header class="hero">
      <figure class="hero-fig">
        <img src="${esc(p.hero.src)}" alt="${esc(p.hero.alt)}" ${p.hero.w ? `width="${p.hero.w}" height="${p.hero.h}" ` : ''}fetchpriority="high" decoding="async"${p.hero.wide ? ' class="wide"' : p.hero.tall ? ' class="tall"' : ''}>
        ${creditLine(p.hero.credit, 'Photo')}
      </figure>
      <div class="hero-text">
        <p class="kicker">${esc(p.region)}</p>
        <h1>${esc(p.name)}</h1>
        <p class="where">${esc(p.where)}</p>
        <p class="intro">${esc(p.intro)}</p>
        ${p.hello ? `<p class="hello">${esc(p.hello)}</p>` : ''}
      </div>
    </header>

    <nav class="jump" aria-label="On this page">
      ${listen ? '<a href="#listen">🎧 Listen</a>' : ''}${ar ? '<a href="#artist">🎤 Artist</a>' : ''}${watch ? '<a href="#watch">🎬 Watch</a>' : ''}
      ${instruments ? '<a href="#instruments">🪕 Instruments</a>' : ''}${arts ? '<a href="#arts">💃 Dance &amp; arts</a>' : ''}
      ${people ? '<a href="#people">⭐ People</a>' : ''}${facts ? '<a href="#facts">💡 Did you know?</a>' : ''}
    </nav>

    ${listen ? `<section id="listen" class="block"><h2>🎧 Listen</h2><ul class="grid tracks${few(p.listen)}">${listen}</ul></section>` : ''}
    ${artist ? `<section id="artist" class="block"><h2>🎤 Hear the artist</h2>${artist}</section>` : ''}
    ${watch ? `<section id="watch" class="block"><h2>🎬 Watch</h2><ul class="grid videos${few(p.watch)}">${watch}</ul></section>` : ''}
    ${instruments ? `<section id="instruments" class="block"><h2>🪕 Instruments</h2><ul class="grid instruments${few(p.instruments)}">${instruments}</ul></section>` : ''}
    ${arts ? `<section id="arts" class="block"><h2>💃 Dance &amp; arts</h2><ul class="grid arts${few(p.arts)}">${arts}</ul></section>` : ''}
    ${people ? `<section id="people" class="block"><h2>⭐ People to know</h2><ul class="grid people${few(p.people)}">${people}</ul></section>` : ''}
    ${facts ? `<section id="facts" class="block"><h2>💡 Did you know?</h2><ul class="facts">${facts}</ul></section>` : ''}
    ${more ? `<section class="block"><h2>🔗 Hear more</h2><p class="muted">These open other websites. Ask your teacher first.</p><ul class="links">${more}</ul></section>` : ''}
    ${sources ? `<section class="block sources"><h2>Sources</h2><ul class="links">${sources}</ul></section>` : ''}
    <nav class="back bottom"><a href="#/" class="back-link">← Back to the map</a></nav>`;
}

// ---------------------------------------------------------------- credits page

async function renderCredits() {
  const all = await Promise.all(state.index.places.map((p) => loadPlace(p.id)));
  const rows = [];
  const push = (place, what, c) => c && rows.push(`<tr><td>${esc(place)}</td><td>${esc(what)}</td><td>${esc(c.by)}</td><td>${c.licenceUrl ? `<a href="${esc(c.licenceUrl)}" target="_blank" rel="noopener">${esc(c.licence)}</a>` : esc(c.licence)}</td><td>${c.source ? `<a href="${esc(c.source)}" target="_blank" rel="noopener">link</a>` : ''}</td></tr>`);
  for (const p of all) {
    push(p.name, 'Main photo', p.hero.credit);
    for (const t of p.listen || []) push(p.name, `Recording: ${t.title}`, t.credit);
    for (const v of p.watch || []) push(p.name, `Video: ${v.title}`, v.credit);
    for (const i of p.instruments || []) push(p.name, `Photo: ${i.name}`, i.img.credit);
    for (const a of p.arts || []) push(p.name, `Photo: ${a.name}`, a.img.credit);
    for (const m of p.people || []) if (m.img) push(p.name, `Photo: ${m.name}`, m.img.credit);
  }
  for (const [id, inst] of Object.entries(state.index.instruments)) push('Play it!', `Samples: ${inst.name}`, inst.credit);
  for (const m of state.index.mapCredits || [state.index.mapCredit]) push('Map', m.what || 'World map outlines', m);
  $('#creditsView').innerHTML = `
    <nav class="back"><a href="#/" class="back-link">← Back to the map</a></nav>
    <h1 class="title small">Credits</h1>
    <p class="lead">Every photo, recording and sample here is real: real people, real instruments, real places. None of it is made by AI or by a synthesizer.
      Thank you to everyone who shared their work under an open licence.</p>
    <div class="table-wrap"><table class="credits"><thead><tr><th>Place</th><th>What</th><th>By</th><th>Licence</th><th>Source</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
}

// ---------------------------------------------------------------- Play it!

const KEYS = ['z', 'x', 'c', 'v', 'b', 'n', 'm', ',', '.', '/', 'a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', ';', 'q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'];
const play = { ctx: null, inst: null, buffers: [], els: [], midi: null, master: null, loadId: 0 };

function audioCtx() {
  if (!play.ctx) {
    play.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    play.master = play.ctx.createGain();
    play.master.gain.value = 0.9;
    play.master.connect(play.ctx.destination);
  }
  if (play.ctx.state === 'suspended') play.ctx.resume();
  return play.ctx;
}

const NOTE_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const noteName = (m) => `${NOTE_NAMES[((Math.round(m) % 12) + 12) % 12]}${Math.floor(Math.round(m) / 12) - 1}`;

async function openPlayer(id) {
  const inst = state.index.instruments[id];
  if (!inst) return;
  document.querySelectorAll('audio, video').forEach((m) => m.pause()); // the instrument is the only sound now
  const dlg = $('#playDialog');
  // a newer Play it! (or a closed one) wins: an older, slower download must not fill the board later
  const loadId = ++play.loadId;
  play.inst = inst;
  play.buffers = [];
  play.els = [];
  $('#playTitle').textContent = `Play it! ${inst.name}`;
  $('#playHint').textContent = inst.hint;
  $('#playCredit').innerHTML = creditLine(inst.credit, 'Samples').replace(/^<p class="credit">|<\/p>$/g, '');
  const status = $('#playStatus');
  status.textContent = 'Loading the real sounds…';
  const board = $('#playBoard');
  board.className = `play-board ${inst.layout}`;
  board.innerHTML = '';
  dlg.showModal();
  const ctx = audioCtx();
  try {
    // several bars or strings can share one real recording, retuned by a small amount (note.rate)
    const srcs = [...new Set(inst.notes.flatMap((n) => [n.src, ...(n.layer || [])]))];
    const decoded = new Map(await Promise.all(srcs.map(async (src) => [src, await ctx.decodeAudioData(await (await fetch(src)).arrayBuffer())])));
    // some real recordings are very quiet (marimba, mbira, guiro): lift a quiet sample toward a comfortable peak (never more than 40x)
    const lift = (buf) => { let pk = 0; const d = buf.getChannelData(0); for (let k = 0; k < d.length; k += 5) pk = Math.max(pk, Math.abs(d[k])); return pk > 0 && pk < 0.3 ? Math.min(40, 0.5 / pk) : 1; };
    if (loadId !== play.loadId) return;
    play.buffers = inst.notes.map((n) => ({ buf: decoded.get(n.src), rate: n.rate || 1, boost: lift(decoded.get(n.src)), layer: (n.layer || []).map((l) => decoded.get(l)) }));
  } catch (err) {
    if (loadId === play.loadId) status.textContent = 'Sorry, the sounds did not load. Check your connection and try again.';
    return;
  }
  const n = inst.notes.length;
  board.innerHTML = inst.notes.map((note, i) => {
    const key = KEYS[i] ? KEYS[i].toUpperCase() : '';
    const size = inst.layout === 'bars' ? `style="--len:${(100 - (i * 55) / Math.max(1, n - 1)).toFixed(1)}%"` : inst.layout === 'strings' ? `style="--len:${(100 - (i * 55) / Math.max(1, n - 1)).toFixed(1)}%"` : '';
    return `<button type="button" class="pk ${esc(note.color || '')}" data-i="${i}" ${size} aria-label="${esc(note.label || noteName(note.midi))}${key ? `, key ${key}` : ''}">
      <span class="pk-body"></span>
      <span class="pk-note">${esc(note.label || noteName(note.midi))}</span>
      ${key ? `<kbd>${esc(key)}</kbd>` : ''}
    </button>`;
  }).join('');
  play.els = [...board.querySelectorAll('.pk')];
  fitBoard();
  status.textContent = board.classList.contains('scrolls')
    ? 'Ready! Tap the keys, and swipe sideways to reach the rest. Letter keys and a MIDI keyboard work too.'
    : 'Ready! Click, tap or use the letter keys. A MIDI keyboard works too.';
  setUpMidi();
}

/** On a narrow screen some instruments are wider than the window: let a finger swipe scroll them. */
function fitBoard() {
  const board = $('#playBoard');
  board.classList.toggle('scrolls', board.scrollWidth > board.clientWidth + 2);
}

function strike(i, velocity = 0.9) {
  const note = play.buffers[i];
  if (!note) return;
  const ctx = audioCtx();
  const g = ctx.createGain();
  g.gain.value = (0.25 + 0.75 * velocity) * (play.inst.gain || 1) * (note.boost || 1);
  g.connect(play.master);
  for (const buf of [note.buf, ...note.layer]) {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = note.rate;
    src.connect(g);
    src.start();
  }
  const el = play.els[i];
  if (el) {
    el.classList.remove('hit');
    void el.offsetWidth;
    el.classList.add('hit');
  }
}

/** A MIDI key plays the nearest real note of the instrument (no re-tuning: the instrument keeps its own tuning). */
function nearestNote(midi) {
  const notes = play.inst.notes;
  if (play.inst.layout === 'pads') return ((midi - 36) % notes.length + notes.length) % notes.length;
  let best = 0;
  for (let i = 1; i < notes.length; i++) if (Math.abs(notes[i].midi - midi) < Math.abs(notes[best].midi - midi)) best = i;
  return best;
}

async function setUpMidi() {
  if (play.midi || !navigator.requestMIDIAccess) return;
  try {
    play.midi = await navigator.requestMIDIAccess();
    const hook = () => {
      for (const input of play.midi.inputs.values()) {
        input.onmidimessage = (m) => {
          const [st, note, vel] = m.data;
          if ((st & 0xf0) === 0x90 && vel > 0 && $('#playDialog').open) strike(nearestNote(note), vel / 127);
        };
      }
    };
    hook();
    play.midi.onstatechange = hook;
  } catch {
    // no MIDI permission: keys, mouse and touch still work
  }
}

function wirePlayer() {
  const dlg = $('#playDialog');
  const board = $('#playBoard');
  let down = false;
  board.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.pk');
    if (!el) return;
    e.preventDefault();
    down = true;
    try { board.releasePointerCapture?.(e.pointerId); } catch { /* the pointer is already gone */ }
    strike(+el.dataset.i);
  });
  // slide across bars or strings to play them one after another (a glissando)
  board.addEventListener('pointerover', (e) => {
    if (!down || play.inst?.layout === 'pads') return;
    const el = e.target.closest('.pk');
    if (el) strike(+el.dataset.i, 0.6);
  });
  addEventListener('pointerup', () => { down = false; });
  addEventListener('pointercancel', () => { down = false; }); // a swipe that turned into scrolling
  addEventListener('resize', () => { if (dlg.open) fitBoard(); });
  board.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('.pk')) {
      e.preventDefault();
      strike(+e.target.closest('.pk').dataset.i);
    }
  });
  addEventListener('keydown', (e) => {
    if (!dlg.open || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    const i = KEYS.indexOf(e.key.toLowerCase());
    if (i >= 0 && i < play.buffers.length) {
      e.preventDefault();
      strike(i);
    }
  });
  $('#playClose').onclick = () => dlg.close();
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
}

// ---------------------------------------------------------------- routing

async function route() {
  const hash = location.hash || '#/';
  const pd = document.getElementById('playDialog'); if (pd && pd.open) pd.close(); // back/forward must not leave a player open over another page
  const views = { map: $('#mapView'), place: $('#placeView'), credits: $('#creditsView') };
  const show = (name) => { for (const [k, el] of Object.entries(views)) el.hidden = k !== name; document.body.classList.toggle('on-map', name === 'map'); };
  document.querySelectorAll('audio, video').forEach((m) => m.pause());
  const m = hash.match(/^#\/place\/([a-z0-9-]+)/);
  if (m) {
    const id = m[1];
    const pin = state.index.places.find((p) => p.id === id);
    if (!pin) { location.hash = '#/'; return; }
    if (!views.map.hidden && state.svg) await flyTo({ x: pin.x - 260, y: pin.y - 260 / state.A / 2, w: 520 }, 600);
    if (!state.places.has(id)) setStatus(`Loading ${pin.name}…`);
    try {
      const place = await loadPlace(id);
      setStatus('');
      if ((location.hash || '#/') !== hash) return; // the visitor already went somewhere else
      views.place.innerHTML = renderPlace(place);
      makeZoomable(views.place);
      document.title = `${place.name} · World Music Map · Mr. Arthur's Music Lab`;
      show('place');
      scrollTo(0, 0);
      views.place.querySelector('h1')?.focus?.();
    } catch {
      // say what happened and offer a way out, instead of silently sending the visitor back to the map
      setStatus('');
      if ((location.hash || '#/') !== hash) return;
      views.place.innerHTML = stateBox('This page could not load', `${pin.name} did not load. Check your connection, then try again.`, 'data-retry');
      document.title = `${pin.name} · World Music Map · Mr. Arthur's Music Lab`;
      show('place');
      scrollTo(0, 0);
      views.place.querySelector('h1')?.focus?.();
    }
    return;
  }
  if (hash.startsWith('#/credits')) {
    setStatus('Loading the credits…');
    try { await renderCredits(); } catch { $('#creditsView').innerHTML = stateBox('The credits could not load', 'Check your connection, then try again.', 'data-retry'); }
    setStatus('');
    show('credits');
    document.title = "Credits · World Music Map · Mr. Arthur's Music Lab";
    scrollTo(0, 0);
    return;
  }
  document.title = "World Music Map · Mr. Arthur's Music Lab";
  const wasHidden = views.map.hidden;
  show('map');
  if (wasHidden && state.svg) { measureScreen(); state.vb = startView(); applyViewBox(); }
  setTimeout(() => $('#mapHint')?.classList.add('gone'), 7000);
}

// ---- enlarge a picture on click, close on click / Esc
function makeZoomable(root) {
  root.querySelectorAll('img').forEach((im) => {
    if (im.closest('a, button')) return;
    im.classList.add('zoomable');
    im.tabIndex = 0;
    im.setAttribute('role', 'button');
    im.setAttribute('aria-label', `Enlarge picture: ${im.alt || ''}`.trim());
  });
}
// Size the enlarged picture to fill the screen. Small originals (about 1 in 10) are scaled up, at most 2.4x, instead of sitting small in the middle.
function fitLightbox() {
  const img = $('#lbImg');
  if (!img.naturalWidth || $('#lightbox').hidden) return;
  const capH = Math.min(170, $('#lbCap').offsetHeight + $('#lbCredit').offsetHeight + 30);
  const availW = Math.min(1400, innerWidth - 32);
  const availH = Math.max(160, innerHeight - 32 - capH - 8);
  const s = Math.min(availW / img.naturalWidth, availH / img.naturalHeight, 2.4);
  img.style.width = `${Math.round(img.naturalWidth * s)}px`;
  img.style.height = `${Math.round(img.naturalHeight * s)}px`;
}
addEventListener('resize', fitLightbox);
$('#lbImg')?.addEventListener('load', fitLightbox);
function openLightbox(im) {
  const box = $('#lightbox');
  $('#lbImg').style.width = ''; $('#lbImg').style.height = ''; // forget the size of the last picture
  const holder = im.closest('figure') || im.closest('li') || im.parentElement;
  // the picture's own credit: in a recording card the last credit line belongs to the picture
  const credits = [...(holder?.querySelectorAll('.credit') || [])];
  const credit = im.classList.contains('track-img') ? credits.slice(-1) : credits;
  $('#lbImg').alt = im.alt || '';
  $('#lbCap').textContent = holder?.querySelector('figcaption')?.textContent || im.alt || '';
  $('#lbCredit').innerHTML = credit.map((c) => c.outerHTML).join('');
  box.hidden = false;
  $('#lbImg').src = im.currentSrc || im.src; // set last: the load handler sizes it once caption and credit are in place
  if ($('#lbImg').complete) fitLightbox();
  document.body.classList.add('lb-open');
  $('#lbClose').focus();
  box._from = im;
}
function closeLightbox() {
  const box = $('#lightbox');
  if (box.hidden) return;
  box.hidden = true;
  document.body.classList.remove('lb-open');
  $('#lbImg').removeAttribute('src');
  box._from?.focus?.({ preventScroll: true });
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeLightbox();
  const box = $('#lightbox');
  if (e.key === 'Tab' && !box.hidden) {
    // keep Tab inside the open picture: the page behind it is not reachable until it is closed
    const stops = [...box.querySelectorAll('button, a[href]')];
    if (!stops.length) return;
    const first = stops[0];
    const last = stops[stops.length - 1];
    if (!box.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  const im = e.target.closest?.('img.zoomable');
  if (im && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openLightbox(im); }
});

// ---------------------------------------------------------------- loading, errors, files that fail

/** A page-sized message with a way out (used when a place, the credits or the whole map cannot load). */
function stateBox(title, text, button) {
  return `<nav class="back"><a href="#/" class="back-link">← Back to the map</a></nav>
    <div class="state-box" role="alert"><h1 tabindex="-1">${esc(title)}</h1><p>${esc(text)}</p>${button ? `<button type="button" class="play-btn" ${button}>Try again</button>` : ''}</div>`;
}
/** "Loading…" appears only if a page takes more than a moment, so quick loads do not flash. */
let statusTimer = 0;
function setStatus(text) {
  const el = $('#appStatus');
  clearTimeout(statusTimer);
  el.hidden = true;
  if (text) statusTimer = setTimeout(() => { el.textContent = text; el.hidden = false; }, 250);
}

// A recording or video that fails says so, with a Try again button; a picture that fails gets a plain frame (its alt text shows).
document.addEventListener('error', (e) => {
  const t = e.target;
  if (t instanceof HTMLMediaElement) {
    if (t.nextElementSibling?.classList.contains('media-error')) return;
    t.insertAdjacentHTML('afterend', `<p class="media-error" role="alert">Sorry, this ${t instanceof HTMLVideoElement ? 'video' : 'recording'} did not load. Check your connection. <button type="button" class="media-retry">Try again</button></p>`);
  } else if (t instanceof HTMLImageElement && t.id !== 'lbImg') t.classList.add('img-failed');
}, true);
document.addEventListener('loadeddata', (e) => {
  const t = e.target;
  if (t instanceof HTMLMediaElement && t.nextElementSibling?.classList.contains('media-error')) t.nextElementSibling.remove();
}, true);

// ---- only one recording or video plays at a time
document.addEventListener('play', (e) => {
  if (!(e.target instanceof HTMLMediaElement)) return;
  document.querySelectorAll('audio, video').forEach((m) => { if (m !== e.target && !m.paused) m.pause(); });
}, true);

document.addEventListener('click', (e) => {
  const lb = e.target.closest('#lightbox');
  if (lb) { if (!e.target.closest('a')) closeLightbox(); return; }
  const zoom = e.target.closest('img.zoomable');
  if (zoom) { openLightbox(zoom); return; }
  const retry = e.target.closest('[data-retry]');
  if (retry) { route(); return; }
  if (e.target.closest('[data-reload]')) { location.reload(); return; }
  const mediaRetry = e.target.closest('.media-retry');
  if (mediaRetry) {
    const box = mediaRetry.closest('.media-error');
    const m = box?.previousElementSibling;
    box?.remove();
    if (m instanceof HTMLMediaElement) m.load();
    return;
  }
  const b = e.target.closest('[data-play]');
  if (b) openPlayer(b.dataset.play);
  const jump = e.target.closest('.jump a');
  if (jump) {
    e.preventDefault();
    document.querySelector(jump.getAttribute('href'))?.scrollIntoView({ behavior: 'smooth' });
  }
});

(async function start() {
  try {
    const res = await fetch('data/index.json');
    if (!res.ok) throw new Error('index');
    state.index = await res.json();
    await setUpMap();
  } catch {
    $('#app').innerHTML = '<div class="state-box" role="alert"><h1 tabindex="-1">The map could not load</h1><p>Check your connection, then try again.</p><button type="button" class="play-btn" data-reload>Try again</button></div>';
    return;
  }
  renderPlaceList();
  wirePlayer();
  addEventListener('hashchange', route);
  route();
  if (new URLSearchParams(location.search).has('debug')) window.__wm = state;
})();


// Apple Music players: nothing from Apple loads until the student presses the button.
document.addEventListener('click', (e) => {
  const btn = e.target.closest && e.target.closest('.am-load');
  if (!btn) return;
  const f = document.createElement('iframe');
  f.src = `https://embed.music.apple.com/us/album/album/${encodeURIComponent(btn.dataset.coll)}?i=${encodeURIComponent(btn.dataset.track)}`;
  f.title = `Apple Music player: ${btn.dataset.title}`;
  f.height = '150';
  f.allow = 'autoplay *; encrypted-media *; clipboard-write';
  f.sandbox = 'allow-forms allow-popups allow-same-origin allow-scripts allow-storage-access-by-user-activation allow-top-navigation-by-user-activation';
  f.className = 'am-frame';
  btn.replaceWith(f);
});
