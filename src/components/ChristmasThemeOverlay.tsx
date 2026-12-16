import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Sparkles } from 'lucide-react';
import {
  playHoHoHo,
  playJingle,
  playJingleBellsIntro,
  playNextOrnamentNote,
  playSparkle,
} from '../audio/christmasSounds';

interface ChristmasThemeOverlayProps {
  onClose: () => void;
}

const RED = '#c81e1e';
const DARK_RED = '#7f1d1d';
const GREEN = '#15803d';
const DARK_GREEN = '#14532d';

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/* ---------------- Snow: about ten times the normal holiday snow, in three layers ---------------- */

interface Flake { x: number; y: number; r: number; vy: number; sway: number; phase: number; layer: number; star: boolean }

const SnowStorm: React.FC = () => {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    let w = 0;
    let h = 0;
    let flakes: Flake[] = [];
    let raf = 0;
    let last = 0;
    let clock = 0;

    const make = (anywhere: boolean): Flake => {
      const layer = Math.random() < 0.45 ? 0 : Math.random() < 0.65 ? 1 : 2;
      const r = layer === 0 ? 0.8 + Math.random() * 1.2 : layer === 1 ? 1.6 + Math.random() * 1.6 : 2.6 + Math.random() * 2.4;
      return {
        x: Math.random() * w,
        y: anywhere ? Math.random() * h : -8 - Math.random() * 60,
        r,
        vy: 22 + r * 16 + Math.random() * 14,
        sway: 6 + Math.random() * 22,
        phase: Math.random() * Math.PI * 2,
        layer,
        star: layer === 2 && Math.random() < 0.3,
      };
    };
    const size = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = w;
      canvas.height = h;
      const target = Math.max(160, Math.min(560, Math.round((w * h) / 3600)));
      while (flakes.length < target) flakes.push(make(true));
      if (flakes.length > target) flakes = flakes.slice(0, target);
    };
    const alpha = [0.5, 0.75, 0.95];

    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      if (document.hidden) { last = 0; return; }
      if (t - last < 33) return; // about 30 frames a second: smooth enough and kind to Chromebooks
      const dt = last ? Math.min(0.1, (t - last) / 1000) : 0.033;
      last = t;
      clock += dt;
      const wind = Math.sin(clock * 0.25) * 18 + Math.sin(clock * 0.07) * 10;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#ffffff';
      for (let layer = 0; layer < 3; layer++) {
        ctx.globalAlpha = alpha[layer];
        ctx.beginPath();
        for (let i = 0; i < flakes.length; i++) {
          const f = flakes[i];
          if (f.layer !== layer) continue;
          f.y += f.vy * dt;
          f.x += wind * (0.4 + layer * 0.3) * dt;
          f.phase += dt;
          if (f.y > h + 8 || f.x < -30 || f.x > w + 30) {
            flakes[i] = make(false);
            continue;
          }
          if (f.star) continue;
          const x = f.x + Math.sin(f.phase) * f.sway;
          ctx.moveTo(x + f.r, f.y);
          ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
        }
        ctx.fill();
      }
      // A few big six-armed snowflakes that spin as they fall
      ctx.globalAlpha = 0.95;
      ctx.lineWidth = 1.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (const f of flakes) {
        if (!f.star) continue;
        const x = f.x + Math.sin(f.phase) * f.sway;
        const arm = f.r * 2.1;
        for (let k = 0; k < 3; k++) {
          const a = f.phase * 0.6 + (k * Math.PI) / 3;
          const dx = Math.cos(a) * arm;
          const dy = Math.sin(a) * arm;
          ctx.moveTo(x - dx, f.y - dy);
          ctx.lineTo(x + dx, f.y + dy);
        }
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    };

    size();
    raf = requestAnimationFrame(frame);
    let resizeTimer = 0;
    const onResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(size, 150);
    };
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(resizeTimer);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return <canvas ref={ref} className="fixed inset-0 pointer-events-none z-20 print:hidden" aria-hidden="true" />;
};

/* ---------------- Drawings (red and green only, plus snow white) ---------------- */

const Reindeer: React.FC<{ rudolph?: boolean }> = ({ rudolph }) => (
  <svg viewBox="0 0 80 60" className="w-14 sm:w-16 h-auto overflow-visible" aria-hidden="true">
    {/* legs mid-gallop */}
    <g stroke="#5b3a22" strokeWidth="3.6" strokeLinecap="round">
      <line x1="34" y1="38" x2="23" y2="47" />
      <line x1="38" y1="40" x2="29" y2="53" />
      <line x1="55" y1="38" x2="68" y2="46" />
      <line x1="59" y1="37" x2="73" y2="41" />
    </g>
    <ellipse cx="46" cy="32" rx="20" ry="10" fill="#8b5a36" />
    <circle cx="66" cy="28" r="3.2" fill="#fff7ed" />
    <path d="M30 31 L21 17 L28 14 L37 27 Z" fill="#8b5a36" />
    <ellipse cx="20" cy="15" rx="8.5" ry="5.6" fill="#8b5a36" transform="rotate(-14 20 15)" />
    <path d="M25 10 L29 6 L28 12 Z" fill="#6b4226" />
    <g stroke="#e7c9a0" strokeWidth="2" strokeLinecap="round" fill="none">
      <path d="M22 10 L25 1 M24 5 L29 3" />
      <path d="M19 10 L16 2 M17 6 L12 4" />
    </g>
    <circle cx="19" cy="13" r="1.3" fill="#1c1917" />
    {/* green collar with a red bell */}
    <path d="M27 24 L35 21" stroke={GREEN} strokeWidth="4" strokeLinecap="round" />
    <circle cx="31" cy="26" r="2.4" fill={RED} />
    {rudolph ? (
      <>
        <circle cx="11.5" cy="17" r="6" fill="#ef4444" opacity="0.35" className="xmas-nose-glow" />
        <circle cx="11.5" cy="17" r="3" fill="#ef4444" />
      </>
    ) : (
      <circle cx="11.5" cy="17" r="2.4" fill="#3b2416" />
    )}
  </svg>
);

const Sleigh: React.FC = () => (
  <div className="relative w-28 sm:w-32">
    <span className="absolute left-[34%] -top-5 sm:-top-6 text-4xl sm:text-5xl leading-none select-none" aria-hidden="true">🎅</span>
    <svg viewBox="0 0 120 70" className="relative w-full h-auto" aria-hidden="true">
      {/* sack of presents */}
      <ellipse cx="92" cy="22" rx="18" ry="16" fill={GREEN} />
      <path d="M86 8 Q92 2 98 8" stroke={RED} strokeWidth="3" fill="none" />
      <rect x="80" y="4" width="10" height="9" fill={RED} />
      <rect x="84" y="4" width="2" height="9" fill="#fff" />
      {/* sleigh body */}
      <path d="M14 30 Q10 14 22 14 Q28 14 28 22 L30 34 L104 34 Q112 34 110 48 L106 54 L26 54 Q14 52 14 30 Z" fill={RED} />
      <path d="M26 44 L106 44" stroke={GREEN} strokeWidth="4" />
      <path d="M22 14 Q30 14 28 24" stroke="#fde68a" strokeWidth="2" fill="none" opacity="0.8" />
      {/* runners */}
      <path d="M4 52 Q2 64 14 64 L108 64 Q116 64 116 58" stroke={DARK_GREEN} strokeWidth="4" fill="none" strokeLinecap="round" />
      <line x1="34" y1="54" x2="34" y2="64" stroke={DARK_GREEN} strokeWidth="3" />
      <line x1="96" y1="54" x2="96" y2="64" stroke={DARK_GREEN} strokeWidth="3" />
    </svg>
  </div>
);

const Mistletoe: React.FC = () => (
  <svg viewBox="0 0 70 90" className="w-10 sm:w-11 h-auto" aria-hidden="true">
    <line x1="35" y1="0" x2="35" y2="34" stroke={RED} strokeWidth="2" />
    <path d="M35 34 C22 26 18 40 35 38 C52 40 48 26 35 34 Z" fill={RED} />
    <path d="M33 37 L26 50 M37 37 L44 50" stroke={RED} strokeWidth="3" strokeLinecap="round" />
    <g fill={GREEN}>
      <ellipse cx="22" cy="54" rx="13" ry="6" transform="rotate(-35 22 54)" />
      <ellipse cx="48" cy="54" rx="13" ry="6" transform="rotate(35 48 54)" />
      <ellipse cx="28" cy="68" rx="12" ry="5.5" transform="rotate(-70 28 68)" />
      <ellipse cx="42" cy="68" rx="12" ry="5.5" transform="rotate(70 42 68)" />
    </g>
    <g fill="#ffffff" stroke="#d1fae5" strokeWidth="0.8">
      <circle cx="35" cy="52" r="4" />
      <circle cx="30" cy="57" r="3.4" />
      <circle cx="40" cy="57" r="3.4" />
      <circle cx="35" cy="61" r="3" />
    </g>
  </svg>
);

const JingleBells: React.FC = () => (
  <svg viewBox="0 0 80 70" className="w-12 sm:w-14 h-auto" aria-hidden="true">
    <path d="M40 8 C30 0 22 12 40 14 C58 12 50 0 40 8 Z" fill={GREEN} />
    <path d="M38 13 L28 26 M42 13 L52 26" stroke={GREEN} strokeWidth="3" strokeLinecap="round" />
    <g transform="rotate(-14 26 44)">
      <path d="M12 58 Q12 34 26 30 Q40 34 40 58 Z" fill={RED} />
      <rect x="10" y="56" width="32" height="5" rx="2.5" fill={DARK_RED} />
      <circle cx="26" cy="64" r="4" fill={DARK_RED} />
      <path d="M18 40 Q20 34 26 33" stroke="#fecaca" strokeWidth="2" fill="none" />
    </g>
    <g transform="rotate(14 54 44)">
      <path d="M40 58 Q40 34 54 30 Q68 34 68 58 Z" fill={RED} />
      <rect x="38" y="56" width="32" height="5" rx="2.5" fill={DARK_RED} />
      <circle cx="54" cy="64" r="4" fill={DARK_RED} />
      <path d="M46 40 Q48 34 54 33" stroke="#fecaca" strokeWidth="2" fill="none" />
    </g>
  </svg>
);

const CandyCane: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 40 90" className={className} aria-hidden="true">
    <path d="M28 86 L28 22 Q28 6 18 6 Q8 6 8 18" stroke="#ffffff" strokeWidth="9" fill="none" strokeLinecap="round" />
    <path d="M28 86 L28 22 Q28 6 18 6 Q8 6 8 18" stroke={RED} strokeWidth="9" fill="none" strokeDasharray="7 7" />
  </svg>
);

const Holly: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 90 60" className={className} aria-hidden="true">
    <g fill={GREEN} stroke={DARK_GREEN} strokeWidth="1.5">
      <path d="M45 30 L38 22 L30 24 L26 16 L18 18 L14 10 L6 12 Q10 26 24 32 Q36 36 45 30 Z" />
      <path d="M45 30 L52 22 L60 24 L64 16 L72 18 L76 10 L84 12 Q80 26 66 32 Q54 36 45 30 Z" />
      <path d="M45 30 L40 40 L44 46 L40 54 L46 58 Q52 46 50 38 Z" />
    </g>
    <circle cx="41" cy="28" r="5" fill={RED} />
    <circle cx="50" cy="27" r="5" fill={RED} />
    <circle cx="45" cy="35" r="5" fill={RED} />
    <circle cx="39.5" cy="26.5" r="1.4" fill="#fecaca" />
    <circle cx="48.5" cy="25.5" r="1.4" fill="#fecaca" />
  </svg>
);

const SnowDrift: React.FC = () => (
  <svg
    className="absolute bottom-0 left-0 w-full h-5 sm:h-6 pointer-events-none"
    viewBox="0 0 400 30"
    preserveAspectRatio="none"
    aria-hidden="true"
  >
    <path d="M0 30 L0 16 Q20 6 44 14 Q70 22 96 10 Q124 0 150 12 Q176 22 204 9 Q232 -1 260 12 Q290 24 318 10 Q346 0 372 12 Q390 18 400 12 L400 30 Z" fill="#ffffff" opacity="0.95" />
    <path d="M0 30 L0 22 Q40 16 80 22 Q140 28 200 20 Q260 14 320 22 Q370 27 400 20 L400 30 Z" fill="#e0f2fe" opacity="0.7" />
  </svg>
);

/* ---------------- Interactive pieces ---------------- */

interface Flight { id: number; dir: 'ltr' | 'rtl'; top: number; dur: number }
interface Pop { id: number; x: number; y: number; glyph: string; kind: 'drop' | 'float' }
interface Bubble { id: number; x: number; y: number; text: string }

let uid = 1;

export const ChristmasThemeOverlay: React.FC<ChristmasThemeOverlayProps> = ({ onClose }) => {
  const [reduced] = useState<boolean>(prefersReducedMotion);
  const [showBanner, setShowBanner] = useState<boolean>(true);
  const [flight, setFlight] = useState<Flight | null>(null);
  const [pops, setPops] = useState<Pop[]>([]);
  const [bubble, setBubble] = useState<Bubble | null>(null);
  // The garland hangs along the top edge of the score paper (inside the scrolling page, so it moves with the
  // paper and never sits over a button). paper = where the paper is inside its wrapper.
  const [paperHost, setPaperHost] = useState<HTMLElement | null>(null);
  const [paper, setPaper] = useState<{ left: number; top: number; width: number }>({ left: 0, top: 0, width: 600 });
  const [bottomInset, setBottomInset] = useState<number>(0);
  const [ringing, setRinging] = useState<Record<string, number>>({});
  const flightCount = useRef(0);

  // Fanfare + banner on unlock; the site's normal light snow steps aside while this storm runs.
  useEffect(() => {
    playJingleBellsIntro();
    const timer = window.setTimeout(() => setShowBanner(false), 6000);
    document.documentElement.classList.add('mra-xmas-secret');
    return () => {
      window.clearTimeout(timer);
      document.documentElement.classList.remove('mra-xmas-secret');
    };
  }, []);

  useEffect(() => {
    let ro: ResizeObserver | null = null;
    let tries = 0;
    let retry = 0;
    const measure = () => {
      const sheet = document.getElementById('staff-composer-scroll-container');
      if (sheet?.parentElement) {
        setPaper({ left: sheet.offsetLeft, top: sheet.offsetTop, width: sheet.offsetWidth });
      }
      // Sit on top of Staff Composer's bottom bar instead of covering it
      let inset = 0;
      document.querySelectorAll<HTMLElement>('div.fixed.bottom-0').forEach((el) => {
        if (el.closest('[data-xmas]')) return;
        const r = el.getBoundingClientRect();
        if (r.width > 300 && r.height < 90 && r.bottom >= window.innerHeight - 2) inset = Math.max(inset, Math.round(r.height));
      });
      setBottomInset(inset);
    };
    const attach = () => {
      const sheet = document.getElementById('staff-composer-scroll-container');
      const host = sheet?.parentElement || null;
      if (!sheet || !host) {
        if (tries++ < 20) retry = window.setTimeout(attach, 250);
        return;
      }
      setPaperHost(host);
      measure();
      if ('ResizeObserver' in window) {
        ro = new ResizeObserver(measure);
        ro.observe(sheet);
        ro.observe(host);
      }
    };
    attach();
    window.addEventListener('resize', measure);
    const late = window.setTimeout(measure, 600);
    return () => {
      ro?.disconnect();
      window.clearTimeout(retry);
      window.clearTimeout(late);
      window.removeEventListener('resize', measure);
    };
  }, []);

  // Santa flies across every 14–22 seconds, taking turns left and right.
  useEffect(() => {
    if (reduced) return;
    let timer = 0;
    const launch = () => {
      flightCount.current++;
      const h = window.innerHeight;
      setFlight({
        id: uid++,
        dir: flightCount.current % 2 ? 'ltr' : 'rtl',
        top: Math.round(h * (0.16 + Math.random() * 0.42)),
        dur: 9 + Math.random() * 4,
      });
      timer = window.setTimeout(launch, 14000 + Math.random() * 8000);
    };
    timer = window.setTimeout(launch, 2200);
    return () => window.clearTimeout(timer);
  }, [reduced]);

  const addPops = useCallback((items: Omit<Pop, 'id'>[]) => {
    const withIds = items.map((p) => ({ ...p, id: uid++ }));
    setPops((prev) => [...prev, ...withIds].slice(-40));
    window.setTimeout(() => {
      const ids = new Set(withIds.map((p) => p.id));
      setPops((prev) => prev.filter((p) => !ids.has(p.id)));
    }, 3200);
  }, []);

  const ring = useCallback((key: string) => {
    setRinging((prev) => ({ ...prev, [key]: (prev[key] || 0) + 1 }));
  }, []);

  const clickSanta = (e: React.MouseEvent) => {
    playHoHoHo();
    const { clientX: x, clientY: y } = e;
    setBubble({ id: uid++, x, y: y - 40, text: 'Ho! Ho! Ho!' });
    window.setTimeout(() => setBubble(null), 1800);
    addPops(
      ['🎁', '🎁', '🎁', '🍪', '🎁'].map((glyph, i) => ({
        x: x + (i - 2) * 26 + Math.random() * 10,
        y: y + 10,
        glyph,
        kind: 'drop' as const,
      }))
    );
  };

  const clickMistletoe = (e: React.MouseEvent) => {
    playSparkle();
    ring('mistletoe');
    const { clientX: x, clientY: y } = e;
    addPops(['❤️', '✨', '❤️', '✨', '❤️'].map((glyph, i) => ({ x: x + (i - 2) * 16, y, glyph, kind: 'float' as const })));
  };

  const clickBells = (key: string) => (e: React.MouseEvent) => {
    playJingle();
    ring(key);
    addPops([{ x: e.clientX, y: e.clientY, glyph: '🎶', kind: 'float' }]);
  };

  const clickOrnament = (i: number) => (e: React.MouseEvent) => {
    playNextOrnamentNote();
    ring(`orn${i}`);
    addPops([{ x: e.clientX, y: e.clientY + 6, glyph: '🎵', kind: 'float' }]);
  };

  // Ornaments every ~110 px along the garland; the middle is left for the mistletoe and the ends for the bells.
  const ornamentCount = Math.max(4, Math.min(16, Math.floor(paper.width / 110)));
  const ornaments = Array.from({ length: ornamentCount }, (_, i) => {
    const x = 9 + ((i + 0.5) / ornamentCount) * 82;
    const drop = 2 + ((i * 37) % 4) * 4; // 2–14 px strings, fixed so they don't jump
    return { i, x, drop, color: i % 2 ? GREEN : RED };
  }).filter((o) => Math.abs(o.x - 50) > 4);
  const drape = (n: number) =>
    `M0 3 ${Array.from({ length: n }, (_, i) => {
      const x1 = (i / n) * 400;
      const x2 = ((i + 1) / n) * 400;
      return `Q${(x1 + x2) / 2} 15 ${x2} 3`;
    }).join(' ')}`;
  const swags = Math.max(4, Math.round(paper.width / 140));

  const garland = (
    <div
      data-xmas
      className="absolute z-10 pointer-events-none print:hidden select-none"
      style={{ left: paper.left, top: paper.top - 6, width: paper.width, height: 0 }}
    >
      <svg className="absolute left-0 top-0 w-full h-5" viewBox="0 0 400 20" preserveAspectRatio="none" aria-hidden="true">
        <path d={drape(swags)} stroke={GREEN} strokeWidth="5" fill="none" strokeLinecap="round" />
        <path d={drape(swags)} stroke={RED} strokeWidth="1.6" strokeDasharray="3 5" fill="none" />
      </svg>

      {ornaments.map((o) => (
        <button
          key={`${o.i}-${ringing[`orn${o.i}`] || 0}`}
          type="button"
          onClick={clickOrnament(o.i)}
          title="Click to play the next note of Jingle Bells"
          aria-label="Ornament: plays the next note of Jingle Bells"
          className={`absolute pointer-events-auto cursor-pointer origin-top ${ringing[`orn${o.i}`] ? 'xmas-jiggle' : 'xmas-sway'}`}
          style={{ left: `calc(${o.x}% - 10px)`, top: 8, animationDelay: `${(o.i % 5) * 0.4}s` }}
        >
          <span className="block mx-auto w-px bg-red-700/60" style={{ height: o.drop }} />
          <svg viewBox="0 0 24 30" className="w-5 h-auto drop-shadow-[0_2px_4px_rgba(0,0,0,0.35)]" aria-hidden="true">
            <rect x="9" y="0" width="6" height="5" rx="1" fill={o.color === RED ? GREEN : RED} />
            <circle cx="12" cy="17" r="11" fill={o.color} />
            <path d="M2 17 Q12 21 22 17" stroke={o.color === RED ? '#bbf7d0' : '#fecaca'} strokeWidth="2" fill="none" />
            <circle cx="8" cy="12" r="2.6" fill="#ffffff" opacity="0.6" />
          </svg>
        </button>
      ))}

      {/* Mistletoe in the middle */}
      <button
        key={`mist-${ringing.mistletoe || 0}`}
        type="button"
        onClick={clickMistletoe}
        title="Mistletoe!"
        aria-label="Mistletoe: makes a sparkle"
        className="absolute pointer-events-auto cursor-pointer origin-top xmas-sway-slow"
        style={{ left: 'calc(50% - 20px)', top: 4 }}
      >
        <Mistletoe />
      </button>

      {/* Holly and jingle bells on the left corner, jingle bells on the right corner */}
      <div className="absolute -left-4 -top-5 -rotate-12">
        <Holly className="w-14 sm:w-16 h-auto drop-shadow-md" />
      </div>
      <button
        key={`bl-${ringing.bellsL || 0}`}
        type="button"
        onClick={clickBells('bellsL')}
        title="Ring the jingle bells!"
        aria-label="Jingle bells: ring them"
        className={`absolute pointer-events-auto cursor-pointer origin-top ${ringing.bellsL ? 'xmas-ring' : 'xmas-sway-slow'}`}
        style={{ left: 'calc(5% - 10px)', top: 2 }}
      >
        <JingleBells />
      </button>
      <button
        key={`br-${ringing.bellsR || 0}`}
        type="button"
        onClick={clickBells('bellsR')}
        title="Ring the jingle bells!"
        aria-label="Jingle bells: ring them"
        className={`absolute pointer-events-auto cursor-pointer origin-top ${ringing.bellsR ? 'xmas-ring' : 'xmas-sway-slow'}`}
        style={{ right: -8, top: -8, animationDelay: '0.8s' }}
      >
        <JingleBells />
      </button>
    </div>
  );

  return (
    <>
      {/* Mode pill with a Close button */}
      <div className="fixed top-3 right-4 z-50 flex items-center gap-2 print:hidden select-none animate-in fade-in slide-in-from-top-2 duration-300">
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-red-800/95 border-2 border-green-500 shadow-2xl backdrop-blur-md text-white">
          <span className="text-base xmas-wiggle">🎄</span>
          <span className="text-xs font-black tracking-wider uppercase font-['Fredoka',sans-serif] text-white">
            Christmas Mode
          </span>
          <button
            type="button"
            onClick={onClose}
            title="Return to Normal Theme"
            className="ml-2 flex items-center gap-1 px-2.5 py-1 rounded-full bg-green-700 hover:bg-green-600 active:scale-95 text-white font-extrabold text-xs shadow-md transition-all cursor-pointer border border-green-400"
          >
            <X className="w-3.5 h-3.5" />
            <span>Close Theme</span>
          </button>
        </div>
      </div>

      {/* Unlocked banner */}
      {showBanner && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 pointer-events-none animate-in fade-in zoom-in-90 slide-in-from-bottom-4 duration-300 print:hidden select-none w-[min(92vw,560px)]">
          <div className="bg-red-800/95 border-[3px] border-green-500 text-white px-5 py-3 rounded-2xl shadow-2xl backdrop-blur-md flex items-center gap-3">
            <span className="text-4xl xmas-wiggle">🎅</span>
            <div>
              <div className="flex items-center gap-1.5 text-white font-extrabold text-sm font-['Fredoka',sans-serif]">
                <Sparkles className="w-4 h-4 text-green-300 animate-spin" />
                <span>SECRET CHRISTMAS MODE UNLOCKED!</span>
              </div>
              <p className="text-xs text-red-50 font-medium">
                Merry Christmas! Click Santa when he flies by, ring the jingle bells, tap the mistletoe, and play
                &ldquo;Jingle Bells&rdquo; on the ornaments, one note per click.
              </p>
            </div>
            <span className="text-4xl xmas-wiggle" style={{ animationDelay: '0.4s' }}>🎄</span>
          </div>
        </div>
      )}

      {!reduced && <SnowStorm />}

      {paperHost && createPortal(garland, paperHost)}

      {/* Bottom corners, sitting on the snow just above Staff Composer's bottom bar (look only, never in the way of a click) */}
      <div data-xmas className="fixed left-0 right-0 pointer-events-none z-30 print:hidden select-none" style={{ bottom: bottomInset }}>
        <SnowDrift />
        <div className="absolute bottom-1 left-1 sm:left-4 flex items-end gap-1">
          <div className="flex flex-col items-center">
            <span className="text-2xl leading-none xmas-twinkle" aria-hidden="true">⭐</span>
            <span className="text-5xl sm:text-6xl leading-none -mt-2 drop-shadow-[0_0_14px_rgba(34,197,94,0.6)]" aria-hidden="true">🎄</span>
          </div>
          <span className="text-4xl sm:text-5xl leading-none xmas-bob" aria-hidden="true">⛄</span>
          <span className="text-2xl sm:text-3xl leading-none" aria-hidden="true">🎁</span>
        </div>
        <div className="absolute bottom-1 right-1 sm:right-4 flex items-end gap-1">
          <CandyCane className="w-6 sm:w-7 h-auto -rotate-12 -scale-x-100 drop-shadow-md" />
          <span className="text-3xl sm:text-4xl leading-none" aria-hidden="true">🎁</span>
          <span className="text-4xl sm:text-5xl leading-none" aria-hidden="true">🎁</span>
          <CandyCane className="w-6 sm:w-7 h-auto rotate-12 drop-shadow-md" />
        </div>
      </div>

      {/* Santa's sleigh flying across */}
      {flight && (
        <div
          key={flight.id}
          className={`fixed left-0 z-40 print:hidden select-none pointer-events-none ${flight.dir === 'ltr' ? 'xmas-fly-ltr' : 'xmas-fly-rtl'}`}
          style={{ top: flight.top, animationDuration: `${flight.dur}s` }}
          onAnimationEnd={() => setFlight((f) => (f && f.id === flight.id ? null : f))}
        >
          <div className="xmas-bob" style={{ animationDuration: '1.6s' }}>
            <button
              type="button"
              onClick={clickSanta}
              title="Click Santa!"
              aria-label="Santa's sleigh: click for a surprise"
              className="pointer-events-auto cursor-pointer flex items-end gap-0 drop-shadow-[0_6px_14px_rgba(0,0,0,0.45)]"
              style={{ transform: flight.dir === 'ltr' ? 'scaleX(-1)' : undefined }}
            >
              <Reindeer rudolph />
              <Reindeer />
              <Reindeer />
              <span className="w-3 h-0.5 bg-red-300 mb-6" />
              <Sleigh />
              <span className="ml-1 mb-4 text-lg xmas-twinkle" aria-hidden="true">✨</span>
              <span className="mb-8 text-sm xmas-twinkle" style={{ animationDelay: '0.3s' }} aria-hidden="true">✨</span>
            </button>
          </div>
        </div>
      )}

      {/* Presents falling, hearts and notes floating */}
      <div className="fixed inset-0 pointer-events-none z-40 print:hidden select-none">
        {pops.map((p) => (
          <span
            key={p.id}
            className={`absolute text-2xl ${p.kind === 'drop' ? 'xmas-drop' : 'xmas-float'}`}
            style={{ left: p.x - 12, top: p.y - 12 }}
          >
            {p.glyph}
          </span>
        ))}
        {bubble && (
          <div
            key={bubble.id}
            className="absolute -translate-x-1/2 -translate-y-full px-3 py-1.5 rounded-2xl bg-white text-red-700 font-black text-lg font-['Fredoka',sans-serif] border-[3px] border-green-600 shadow-xl animate-in zoom-in-75 duration-200"
            style={{ left: bubble.x, top: bubble.y }}
          >
            {bubble.text}
          </div>
        )}
      </div>
    </>
  );
};
