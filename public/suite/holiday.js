/* Holiday theme for Mr. Arthur's Music Lab: twinkle lights along the top and gentle snow.
   Loaded by the main app (index.html) and by /suite/suite-header.js, so every student page gets it.

   It switches itself on and off by date: from START until END (local time on the student's device).
   From midnight on January 1 it does nothing at all, and a page left open over New Year's tidies itself away.
   Next year: change the two dates.

   ?holiday=off  turns it off in this browser tab (for the projector), ?holiday=on shows it outside the dates
   (for testing), ?holiday=auto goes back to the dates.
   The only thing it saves is the "Snow on/off" choice on this device. It never sends anything.

   Snow stays off where timing matters (Studio DAW, Beat Machine, MIDI MUSIC); the lights still show there.
   The main app names the open tool in <html data-lab-app="...">. */
(function () {
  'use strict';
  if (window.mraHoliday) return;

  var START = new Date(2026, 11, 15); // 15 Dec 2026, 00:00
  var END = new Date(2027, 0, 1); // 1 Jan 2027, 00:00: back to normal for the new year

  var OVERRIDE_KEY = 'mra_holiday_override';
  var SNOW_KEY = 'mra_holiday_snow_v1';
  var NO_SNOW_APPS = { daw: 1, 'beat-machine': 1 };
  var LIGHT_SNOW_APPS = { 'staff-composer': 1 };

  function isActiveOn(date) { return date >= START && date < END; }

  var override = null;
  try {
    var asked = new URLSearchParams(location.search).get('holiday');
    if (asked === 'on' || asked === 'off') sessionStorage.setItem(OVERRIDE_KEY, asked);
    else if (asked === 'auto') sessionStorage.removeItem(OVERRIDE_KEY);
    override = sessionStorage.getItem(OVERRIDE_KEY);
  } catch (e) { /* storage blocked: follow the dates */ }

  // Pages for grown-ups keep their normal look.
  var excluded = /^\/(wolfie|wolfi|prostaff|educators|hub)(\/|$)/i.test(location.pathname);
  function shouldShow(now) { return !excluded && override !== 'off' && (override === 'on' || isActiveOn(now)); }

  var listeners = [];
  function notify() { for (var i = 0; i < listeners.length; i++) { try { listeners[i](); } catch (e) { /* keep going */ } } }

  function snowWanted() {
    try { return localStorage.getItem(SNOW_KEY) !== 'off'; } catch (e) { return true; }
  }
  function currentApp() { return document.documentElement.getAttribute('data-lab-app') || ''; }
  function snowAllowedHere() {
    if (/^\/midimusic(\/|$)/i.test(location.pathname)) return false;
    return !NO_SNOW_APPS[currentApp()];
  }
  var reduceMotion = false;
  try { reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { /* old browser */ }

  var api = {
    active: false,
    start: START,
    end: END,
    isActiveOn: isActiveOn,
    /** True when snow may fall on the page that is open now (not in the DAW, not with "reduce motion"). */
    snowAllowed: function () { return api.active && !reduceMotion && snowAllowedHere(); },
    snowOn: function () { return snowWanted(); },
    setSnow: function (on) {
      try { localStorage.setItem(SNOW_KEY, on ? 'on' : 'off'); } catch (e) { /* not saved: still works for now */ }
      updateSnow();
      notify();
    },
    /** Calls fn when the theme ends or the snow switch changes. Returns a function that stops listening. */
    onChange: function (fn) {
      listeners.push(fn);
      return function () { listeners = listeners.filter(function (f) { return f !== fn; }); };
    },
  };
  window.mraHoliday = api;
  if (!shouldShow(new Date())) return;
  api.active = true;
  // A page that started before this file arrived can listen for this.
  try { window.dispatchEvent(new Event('mraholiday')); } catch (e) { /* very old browser */ }

  var root = document.documentElement;
  root.classList.add('mra-holiday');
  var css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = (document.currentScript && document.currentScript.src ? document.currentScript.src.replace(/[^/]*$/, '') : '/suite/') + 'holiday.css';
  document.head.appendChild(css);

  var lights = null;
  var canvas = null;
  var toggle = null;

  // ---------- Twinkle lights ----------
  var BULB_GAP = 46;
  function buildLights() {
    if (!lights) {
      lights = document.createElement('div');
      lights.className = 'mra-lights';
      lights.setAttribute('aria-hidden', 'true');
      document.body.appendChild(lights);
    }
    var count = Math.ceil(window.innerWidth / BULB_GAP) + 1;
    if (lights.childElementCount === count) return;
    lights.textContent = '';
    for (var i = 0; i < count; i++) {
      var b = document.createElement('span');
      b.className = 'mra-bulb mra-bulb-' + (i % 4);
      b.style.left = (BULB_GAP / 2 + i * BULB_GAP - 4) + 'px';
      b.style.animationDelay = ((i * 0.37) % 1.6).toFixed(2) + 's';
      lights.appendChild(b);
    }
  }

  // ---------- Snow ----------
  var ctx = null;
  var flakes = [];
  var running = false;
  var rafId = 0;
  var lastT = 0;
  var width = 0;
  var height = 0;

  function flakeTarget() {
    var n = Math.round((width * height) / 17000);
    n = Math.max(14, Math.min(70, n));
    return LIGHT_SNOW_APPS[currentApp()] ? Math.round(n * 0.45) : n;
  }
  function newFlake(anywhere) {
    var r = 1 + Math.random() * 2.4;
    return {
      x: Math.random() * width,
      y: anywhere ? Math.random() * height : -6 - Math.random() * 40,
      r: r,
      vy: 18 + r * 14 + Math.random() * 10, // pixels per second: bigger flakes fall a bit faster
      sway: 8 + Math.random() * 16,
      phase: Math.random() * Math.PI * 2,
      a: 0.45 + Math.random() * 0.45,
    };
  }
  function sizeCanvas() {
    width = window.innerWidth;
    height = window.innerHeight;
    if (canvas) { canvas.width = width; canvas.height = height; }
    var target = flakeTarget();
    while (flakes.length < target) flakes.push(newFlake(true));
    if (flakes.length > target) flakes.length = target;
  }
  function frame(t) {
    rafId = 0;
    if (!running) return;
    rafId = requestAnimationFrame(frame);
    if (t - lastT < 33) return; // about 30 frames a second is plenty for snow and kind to Chromebooks
    var dt = lastT ? Math.min(0.1, (t - lastT) / 1000) : 0.033;
    lastT = t;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#ffffff'; // resizing the canvas resets it
    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i];
      f.y += f.vy * dt;
      f.phase += dt * 0.9;
      var x = f.x + Math.sin(f.phase) * f.sway;
      if (f.y > height + 6) { flakes[i] = newFlake(false); continue; }
      ctx.globalAlpha = f.a;
      ctx.beginPath();
      ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  function startSnow() {
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.className = 'mra-snow';
      canvas.setAttribute('aria-hidden', 'true');
      document.body.appendChild(canvas);
      ctx = canvas.getContext('2d');
    }
    canvas.style.display = '';
    sizeCanvas();
    if (!running) { running = true; lastT = 0; rafId = requestAnimationFrame(frame); }
  }
  function stopSnow() {
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    if (canvas) { ctx.clearRect(0, 0, width, height); canvas.style.display = 'none'; }
  }
  function updateSnow() {
    var want = api.active && api.snowAllowed() && snowWanted() && !document.hidden;
    if (want) { startSnow(); sizeCanvas(); } else stopSnow();
    if (toggle) {
      toggle.hidden = !api.active || !api.snowAllowed();
      toggle.setAttribute('aria-pressed', String(snowWanted()));
      toggle.title = snowWanted() ? 'Snow is on. Click to stop the snow.' : 'Snow is off. Click to let it snow.';
    }
  }

  // ---------- Snow switch in the shared header strip of the plain-HTML tools ----------
  function addHeaderToggle() {
    var bar = document.querySelector('.suite-header');
    if (!bar || toggle) return;
    toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'mra-snow-toggle';
    toggle.setAttribute('aria-label', 'Snow');
    toggle.textContent = '❄';
    toggle.addEventListener('click', function () { api.setSnow(!snowWanted()); });
    var chip = bar.querySelector('.suite-chip');
    bar.insertBefore(toggle, chip || null);
  }

  // ---------- Back to normal at midnight on New Year's Day, even if the page stays open ----------
  function teardown() {
    api.active = false;
    stopSnow();
    root.classList.remove('mra-holiday');
    if (lights) lights.remove();
    if (canvas) canvas.remove();
    if (toggle) toggle.remove();
    lights = canvas = toggle = null;
    clearInterval(clock);
    notify();
  }
  var clock = setInterval(function () { if (!shouldShow(new Date())) teardown(); }, 60 * 1000);

  function init() {
    if (!api.active) return;
    buildLights();
    addHeaderToggle();
    updateSnow();
    var resizeTimer = 0;
    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () { if (!api.active) return; buildLights(); if (running) sizeCanvas(); }, 150);
    });
    document.addEventListener('visibilitychange', function () { if (api.active) updateSnow(); });
    // The main app switches tools without reloading: follow <html data-lab-app>.
    if (window.MutationObserver) {
      new MutationObserver(function () { if (api.active) updateSnow(); })
        .observe(root, { attributes: true, attributeFilter: ['data-lab-app'] });
    }
  }
  if (document.body) init();
  else document.addEventListener('DOMContentLoaded', init);
})();
