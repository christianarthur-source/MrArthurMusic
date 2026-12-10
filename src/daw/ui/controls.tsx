import { ReactNode, useEffect, useRef, useState } from 'react';

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}

export function IconButton({
  label,
  onClick,
  active,
  children,
  className,
  disabled,
  tone = 'default',
  shortcut,
  testId,
  size = 'md',
}: {
  label: string;
  onClick?: (e: React.MouseEvent) => void;
  active?: boolean;
  children: ReactNode;
  className?: string;
  disabled?: boolean;
  tone?: 'default' | 'accent' | 'danger' | 'record' | 'play';
  shortcut?: string;
  testId?: string;
  /** lg: the big transport buttons. */
  size?: 'md' | 'lg';
}) {
  return (
    <button
      type="button"
      title={shortcut ? `${label} (${shortcut})` : label}
      aria-label={label}
      aria-pressed={active === undefined ? undefined : active}
      disabled={disabled}
      data-testid={testId}
      onClick={onClick}
      className={cx(
        'inline-flex items-center justify-center gap-1 font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40',
        size === 'lg' ? 'h-11 min-w-11 rounded-xl px-2.5 text-base' : 'h-8 min-w-8 rounded-lg px-2 text-sm',
        'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-400',
        active
          ? tone === 'record'
            ? 'bg-rose-500 text-white'
            : 'bg-amber-400 text-slate-950'
          : tone === 'play'
            ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
            : tone === 'accent'
            ? 'bg-amber-400/15 text-amber-300 hover:bg-amber-400/25'
            : tone === 'danger'
              ? 'text-rose-300 hover:bg-rose-500/20'
              : tone === 'record'
                ? size === 'lg'
                  ? 'bg-rose-500/15 text-rose-400 hover:bg-rose-500/30'
                  : 'text-rose-400 hover:bg-rose-500/20'
                : 'text-slate-200 hover:bg-slate-700/70',
        className,
      )}
    >
      {children}
    </button>
  );
}

export function SmallToggle({ label, title, active, onClick, color }: { label: string; title: string; active: boolean; onClick: () => void; color: string }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      onClick={onClick}
      className={cx(
        'h-6 w-6 rounded-md text-[11px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-sky-400',
        active ? `${color} text-slate-950` : 'bg-slate-800 text-slate-400 hover:bg-slate-700 hover:text-slate-200',
      )}
    >
      {label}
    </button>
  );
}

export function Slider({
  value,
  min,
  max,
  step,
  onChange,
  onCommit,
  label,
  format,
  className,
  vertical,
  defaultValue,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  onCommit?: () => void;
  label: string;
  format?: (v: number) => string;
  className?: string;
  vertical?: boolean;
  defaultValue?: number;
}) {
  return (
    <input
      type="range"
      aria-label={label}
      title={`${label}: ${format ? format(value) : value}${defaultValue !== undefined ? ' (double-click to reset)' : ''}`}
      aria-valuetext={format ? format(value) : String(value)}
      className={cx('daw-range', vertical && 'daw-range-vertical', className)}
      min={min}
      max={max}
      step={step ?? (max - min) / 200}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      onPointerUp={onCommit}
      onKeyUp={onCommit}
      onDoubleClick={() => {
        if (defaultValue !== undefined) {
          onChange(defaultValue);
          onCommit?.();
        }
      }}
    />
  );
}

/**
 * One requestAnimationFrame loop shared by every meter, so twenty tracks cost one callback per frame
 * and all meters move in step at the display's own refresh rate (60, 90 or 120 Hz).
 */
const frameSubs = new Set<(now: number) => void>();
let frameRaf = 0;
function frameLoop(now: number) {
  frameRaf = frameSubs.size ? requestAnimationFrame(frameLoop) : 0;
  for (const fn of frameSubs) fn(now);
}
export function onEveryFrame(fn: (now: number) => void): () => void {
  frameSubs.add(fn);
  if (!frameRaf) frameRaf = requestAnimationFrame(frameLoop);
  return () => {
    frameSubs.delete(fn);
    if (!frameSubs.size && frameRaf) {
      cancelAnimationFrame(frameRaf);
      frameRaf = 0;
    }
  };
}

/** Meter ballistics: rises instantly, falls smoothly (dB per second), peak marker holds then falls. */
export class MeterBallistics {
  level = -90;
  hold = -90;
  private holdAt = 0;
  private last = 0;
  clipUntil = 0;
  constructor(
    private fall = 26,
    private holdMs = 900,
  ) {}
  update(peak: number, now: number) {
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    this.last = now;
    const db = peak > 1e-5 ? 20 * Math.log10(peak) : -90;
    this.level = Math.max(db, this.level - this.fall * dt);
    if (db >= this.hold) {
      this.hold = db;
      this.holdAt = now;
    } else if (now - this.holdAt > this.holdMs) this.hold = Math.max(this.level, this.hold - this.fall * 0.8 * dt);
    if (peak >= 0.99) this.clipUntil = now + 1500;
  }
}

/** Level meter that reads an analyser every frame without re-rendering React. */
export function Meter({ read, vertical, className }: { read: () => number; vertical?: boolean; className?: string }) {
  const bar = useRef<HTMLDivElement>(null);
  const clip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const b = new MeterBallistics();
    let lastF = -1;
    return onEveryFrame((t) => {
      b.update(read(), t);
      const f = Math.max(0, Math.min(1, (b.level + 54) / 54));
      if (bar.current && Math.abs(f - lastF) > 0.001) {
        lastF = f;
        bar.current.style.transform = vertical ? `scaleY(${f})` : `scaleX(${f})`;
        bar.current.style.background = b.level > -1 ? '#f43f5e' : b.level > -9 ? '#fbbf24' : '#34d399';
      }
      if (clip.current) clip.current.style.opacity = t < b.clipUntil ? '1' : '0';
    });
  }, [read, vertical]);
  return (
    <div className={cx('relative overflow-hidden rounded-sm bg-slate-950', vertical ? 'w-2' : 'h-1.5', className)} aria-hidden>
      <div ref={bar} className={cx('absolute bottom-0 left-0 will-change-transform', vertical ? 'h-full w-full origin-bottom' : 'h-full w-full origin-left')} style={{ transform: vertical ? 'scaleY(0)' : 'scaleX(0)' }} />
      <div ref={clip} className={cx('absolute bg-rose-500 opacity-0', vertical ? 'top-0 h-1 w-full' : 'right-0 h-full w-1')} />
    </div>
  );
}

export function EditableText({ value, onCommit, className, label, maxLength = 40 }: { value: string; onCommit: (v: string) => void; className?: string; label: string; maxLength?: number }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  if (!editing) {
    return (
      <button
        type="button"
        className={cx('truncate text-left hover:underline focus-visible:outline-2 focus-visible:outline-sky-400', className)}
        title={`${label} (click to rename)`}
        onClick={() => {
          setDraft(value);
          setEditing(true);
        }}
      >
        {value}
      </button>
    );
  }
  return (
    <input
      autoFocus
      aria-label={label}
      maxLength={maxLength}
      className={cx('w-full rounded bg-slate-800 px-1 outline-none ring-1 ring-amber-400', className)}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        setEditing(false);
        if (draft.trim() && draft !== value) onCommit(draft.trim());
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') setEditing(false);
      }}
    />
  );
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  // Escape closes, Tab stays inside, focus goes in on open and back to the opener on close.
  useEffect(() => {
    const root = panel.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (root && !root.contains(document.activeElement)) {
      (root.querySelector<HTMLElement>(FOCUSABLE) ?? root).focus({ preventScroll: true });
    }
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current();
      else if (e.key === 'Tab' && root) {
        const items = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.getClientRects().length > 0);
        if (!items.length) {
          e.preventDefault();
          return;
        }
        const first = items[0];
        const last = items[items.length - 1];
        const cur = document.activeElement as HTMLElement | null;
        if (!cur || !root.contains(cur)) {
          e.preventDefault();
          first.focus();
        } else if (e.shiftKey && (cur === first || cur === root)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && cur === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', h);
    return () => {
      window.removeEventListener('keydown', h);
      if (previous && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/70 p-4" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={cx('max-h-[90vh] w-full overflow-auto rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl outline-none', wide ? 'max-w-3xl' : 'max-w-lg')}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="daw-display text-xl text-amber-300">{title}</h2>
          <button className="rounded-lg px-2 py-1 text-slate-400 hover:bg-slate-800 hover:text-white" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/**
 * Close a pop-up menu when the Escape key is pressed or a press lands outside it. Mark the menu panel and the
 * button that opens it with data-menu-root so pressing the button again still toggles normally.
 */
export function useMenuDismiss(open: boolean, close: () => void) {
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!t || !t.closest('[data-menu-root]')) closeRef.current();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current();
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
}

/** Pointer-leave closing is for a mouse only; on touch the finger lifting must not shut the menu. */
export const leaveWithMouse = (close: () => void) => (e: { pointerType: string }) => {
  if (e.pointerType === 'mouse') close();
};

export const fmtDb = (v: number) => (v <= -60 ? '-∞ dB' : `${v > 0 ? '+' : ''}${v.toFixed(1)} dB`);
export const fmtPan = (v: number) => (Math.abs(v) < 0.01 ? 'Center' : v < 0 ? `${Math.round(-v * 100)}% Left` : `${Math.round(v * 100)}% Right`);

// Fader taper (dB ↔ 0..1 travel), roughly like a console fader: more travel near 0 dB.
const TAPER: [number, number][] = [
  [-60, 0],
  [-48, 0.07],
  [-36, 0.16],
  [-24, 0.3],
  [-12, 0.5],
  [-6, 0.64],
  [0, 0.8],
  [6, 1],
];
export function dbToTravel(db: number): number {
  if (db <= TAPER[0][0]) return 0;
  for (let i = 1; i < TAPER.length; i++) {
    const [d1, t1] = TAPER[i];
    const [d0, t0] = TAPER[i - 1];
    if (db <= d1) return t0 + ((db - d0) / (d1 - d0)) * (t1 - t0);
  }
  return 1;
}
export function travelToDb(t: number): number {
  if (t <= 0) return TAPER[0][0];
  for (let i = 1; i < TAPER.length; i++) {
    const [d1, t1] = TAPER[i];
    const [d0, t0] = TAPER[i - 1];
    if (t <= t1) return d0 + ((t - t0) / (t1 - t0)) * (d1 - d0);
  }
  return TAPER[TAPER.length - 1][0];
}

const FADER_MARKS = [6, 0, -6, -12, -24, -48];
const CAP = 28; // cap height in px

/** Console-style volume fader (dB). Drag the cap (Shift = fine), arrow keys, double-click resets. */
export function Fader({
  value,
  onChange,
  onCommit,
  label,
  defaultValue = 0,
  accent = 'var(--color-amber-400)',
}: {
  value: number;
  onChange: (db: number) => void;
  onCommit?: () => void;
  label: string;
  defaultValue?: number;
  accent?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; t: number; h: number } | null>(null);
  const t = dbToTravel(value);
  const set = (travel: number) => onChange(Math.round(travelToDb(Math.max(0, Math.min(1, travel))) * 10) / 10);
  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={-60}
      aria-valuemax={6}
      aria-valuenow={value}
      aria-valuetext={fmtDb(value)}
      title={`${label}: ${fmtDb(value)} (drag; Shift = fine; double-click = 0 dB)`}
      className="relative h-full min-h-[110px] w-11 shrink-0 cursor-ns-resize touch-none select-none rounded-md outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
      onPointerDown={(e) => {
        const r = ref.current!.getBoundingClientRect();
        const h = r.height - CAP;
        const capTop = r.top + (1 - t) * h;
        e.currentTarget.setPointerCapture(e.pointerId);
        if (e.clientY < capTop || e.clientY > capTop + CAP) {
          // Clicked the groove: jump there, then drag.
          const nt = 1 - (e.clientY - r.top - CAP / 2) / h;
          set(nt);
          drag.current = { y: e.clientY, t: Math.max(0, Math.min(1, nt)), h };
        } else drag.current = { y: e.clientY, t, h };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        set(d.t - ((e.clientY - d.y) / d.h) * (e.shiftKey ? 0.2 : 1));
      }}
      onPointerUp={() => {
        if (!drag.current) return;
        drag.current = null;
        onCommit?.();
      }}
      onDoubleClick={() => {
        onChange(defaultValue);
        onCommit?.();
      }}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        e.preventDefault();
        e.stopPropagation();
        const step = e.shiftKey ? 3 : 0.5;
        onChange(Math.max(-60, Math.min(6, value + (e.key === 'ArrowUp' ? step : -step))));
      }}
      onKeyUp={(e) => (e.key === 'ArrowUp' || e.key === 'ArrowDown') && onCommit?.()}
    >
      {/* scale */}
      {FADER_MARKS.map((m) => (
        <div key={m} className="pointer-events-none absolute left-0 flex w-full items-center" style={{ top: `calc(${CAP / 2}px + ${(1 - dbToTravel(m))} * (100% - ${CAP}px))` }}>
          <span className="w-4 -translate-y-px text-right font-mono text-[8px] leading-none text-slate-500">{m > 0 ? `+${m}` : m}</span>
          <span className={cx('ml-1 h-px', m === 0 ? 'w-full bg-slate-500' : 'w-full bg-slate-700/70')} />
        </div>
      ))}
      {/* groove */}
      <div className="pointer-events-none absolute bottom-[14px] left-[calc(50%+6px)] top-[14px] w-1.5 -translate-x-1/2 rounded-full bg-slate-950 ring-1 ring-slate-700" />
      {/* cap */}
      <div
        className="pointer-events-none absolute left-[calc(50%+6px)] flex w-7 -translate-x-1/2 items-center justify-center rounded-[5px] border border-slate-950/60 bg-gradient-to-b from-slate-200 via-slate-400 to-slate-500 shadow-[0_2px_4px_rgba(0,0,0,.6)]"
        style={{ height: CAP, top: `calc(${1 - t} * (100% - ${CAP}px))` }}
      >
        <div className="h-0.5 w-full" style={{ background: accent }} />
      </div>
    </div>
  );
}

const LF_CAP = 9; // fader cap width in px

/**
 * Small horizontal volume fader for a track header, with the track's live level shown inside its
 * groove (same taper as the mixer faders, so sound at full scale reaches the 0 dB mark).
 * The meter runs every animation frame and never re-renders React.
 */
export function LevelFader({
  value,
  onChange,
  onCommit,
  read,
  label,
  defaultValue = 0,
  className,
}: {
  value: number;
  onChange: (db: number) => void;
  onCommit?: () => void;
  read: () => number;
  label: string;
  defaultValue?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const fill = useRef<HTMLDivElement>(null);
  const peak = useRef<HTMLDivElement>(null);
  const clip = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; t: number; w: number } | null>(null);
  const t = dbToTravel(value);
  const set = (travel: number) => onChange(Math.round(travelToDb(Math.max(0, Math.min(1, travel))) * 10) / 10);

  useEffect(() => {
    const b = new MeterBallistics();
    let lastL = -1;
    let lastH = -1;
    let lastClip = false;
    return onEveryFrame((now) => {
      b.update(read(), now);
      const l = b.level <= -60 ? 0 : dbToTravel(b.level);
      const h = b.hold <= -60 ? 0 : dbToTravel(b.hold);
      if (fill.current && Math.abs(l - lastL) > 0.0005) {
        lastL = l;
        fill.current.style.clipPath = `inset(0 ${((1 - l) * 100).toFixed(2)}% 0 0)`;
      }
      if (peak.current && Math.abs(h - lastH) > 0.0005) {
        lastH = h;
        peak.current.style.left = `${(h * 100).toFixed(2)}%`;
        peak.current.style.opacity = h > 0.01 ? '1' : '0';
        peak.current.style.background = b.hold > -0.5 ? '#f43f5e' : b.hold > -9 ? '#fde68a' : '#d1fae5';
      }
      const c = now < b.clipUntil;
      if (clip.current && c !== lastClip) {
        lastClip = c;
        clip.current.style.opacity = c ? '1' : '0';
      }
    });
  }, [read]);

  const z = (db: number) => `${(dbToTravel(db) * 100).toFixed(1)}%`;
  const gradient = `linear-gradient(to right, #059669 0%, #34d399 ${z(-12)}, #fbbf24 ${z(-6)}, #fb923c ${z(-1)}, #f43f5e ${z(0)}, #f43f5e 100%)`;

  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-orientation="horizontal"
      aria-valuemin={-60}
      aria-valuemax={6}
      aria-valuenow={value}
      aria-valuetext={fmtDb(value)}
      title={`${label}: ${fmtDb(value)} (drag; Shift = fine; double-click = 0 dB)`}
      data-testid="track-level-fader"
      className={cx('relative h-4 cursor-ew-resize touch-none select-none rounded outline-none focus-visible:ring-2 focus-visible:ring-sky-400', className)}
      onPointerDown={(e) => {
        const r = ref.current!.getBoundingClientRect();
        const w = Math.max(1, r.width - LF_CAP);
        const capLeft = r.left + t * w;
        e.currentTarget.setPointerCapture(e.pointerId);
        if (e.clientX < capLeft - 2 || e.clientX > capLeft + LF_CAP + 2) {
          const nt = (e.clientX - r.left - LF_CAP / 2) / w;
          set(nt);
          drag.current = { x: e.clientX, t: Math.max(0, Math.min(1, nt)), w };
        } else drag.current = { x: e.clientX, t, w };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        set(d.t + ((e.clientX - d.x) / d.w) * (e.shiftKey ? 0.2 : 1));
      }}
      onPointerUp={() => {
        if (!drag.current) return;
        drag.current = null;
        onCommit?.();
      }}
      onPointerCancel={() => {
        if (!drag.current) return;
        drag.current = null;
        onCommit?.();
      }}
      onDoubleClick={() => {
        onChange(defaultValue);
        onCommit?.();
      }}
      onKeyDown={(e) => {
        const up = e.key === 'ArrowUp' || e.key === 'ArrowRight';
        const down = e.key === 'ArrowDown' || e.key === 'ArrowLeft';
        if (!up && !down) return;
        e.preventDefault();
        e.stopPropagation();
        const step = e.shiftKey ? 3 : 0.5;
        onChange(Math.max(-60, Math.min(6, value + (up ? step : -step))));
      }}
      onKeyUp={(e) => ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) && onCommit?.()}
    >
      {/* groove with the live level inside it */}
      <div className="pointer-events-none absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 overflow-hidden rounded-sm bg-slate-950 ring-1 ring-slate-700/80">
        <div ref={fill} className="absolute inset-0 will-change-[clip-path]" style={{ background: gradient, clipPath: 'inset(0 100% 0 0)' }} />
        <div ref={peak} className="absolute inset-y-0 w-0.5 -translate-x-1/2 opacity-0" />
        <div className="absolute inset-y-0 w-px bg-slate-400/60" style={{ left: z(0) }} />
        <div ref={clip} className="absolute inset-y-0 right-0 w-1 bg-rose-500 opacity-0" />
      </div>
      {/* cap */}
      <div
        className="pointer-events-none absolute top-0 flex h-4 items-center justify-center rounded-[3px] border border-slate-950/70 bg-gradient-to-r from-slate-200 via-slate-300 to-slate-400 shadow-[0_1px_3px_rgba(0,0,0,.6)]"
        style={{ width: LF_CAP, left: `calc(${t} * (100% - ${LF_CAP}px))` }}
      >
        <div className="h-2.5 w-px bg-slate-700" />
      </div>
    </div>
  );
}

/** Progress bar; `progress` null shows a moving "working…" bar for steps with no known length. */
export function ProgressBar({ progress, label }: { progress: number | null; label?: string }) {
  const pct = progress === null ? null : Math.round(Math.max(0, Math.min(1, progress)) * 100);
  return (
    <div className="space-y-1" role="progressbar" aria-label={label ?? 'Progress'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? undefined}>
      {label && (
        <div className="flex justify-between gap-2 text-xs text-slate-300">
          <span className="truncate">{label}</span>
          {pct !== null && <span className="font-mono text-slate-400">{pct}%</span>}
        </div>
      )}
      <div className="relative h-2 overflow-hidden rounded bg-slate-800">
        {pct === null ? <div className="daw-indeterminate absolute inset-y-0 w-1/3 rounded bg-amber-400" /> : <div className="h-full bg-amber-400 transition-[width] duration-200" style={{ width: `${pct}%` }} />}
      </div>
    </div>
  );
}
