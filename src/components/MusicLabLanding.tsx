import React, { useRef, useState } from 'react';
import { ShieldCheck, GraduationCap, ChevronLeft, ChevronRight } from 'lucide-react';
import { StudentSession } from '../utils/classroomApi';
import { LazyClassroomToolBoxModal } from './tools/LazyClassroomToolBoxModal';
import type { ToolId } from './tools/ClassroomToolBoxModal';
import { LabEntry, entryById, hrefForEntry, readRecentTools } from '../labCatalog';
import { isToolId, urlForRoute } from '../routes';
import { useHoliday } from '../utils/holiday';
import { MrArthurAvatarImg } from './MrArthurAvatarImg';
import { ICON_SPRITE, SLIDE_ART } from './landing/labArt';
import './landing/landing.css';

export type MusicLabAppId = 'hub' | 'staff-composer' | 'rhythm-rockstars' | 'beat-machine' | 'daw' | 'staff-wars' | 'big-staff';

interface MusicLabLandingProps {
  onSelectApp: (appId: MusicLabAppId) => void;
  /** The Tool Box tool open on top of the landing page (it has its own address, /?app=metronome). */
  openTool: ToolId | null;
  onOpenTool: (tool: ToolId | null) => void;
  onSwitchTool: (tool: ToolId) => void;
  studentSession: StudentSession | null;
  onOpenClassroom: () => void;
  onOpenEdLaw: () => void;
  onOpenAvatar: () => void;
}

/** How each tool looks on the page: its icon (a <symbol> in labArt.ts), its own colour, the text colour on that
 *  colour, and one short line. Titles come from labCatalog.ts. */
interface ToolLook {
  icon: string;
  color: string;
  on: string;
  blurb: string;
  fact?: string;
  isNew?: boolean;
}

const LOOK: Record<string, ToolLook> = {
  'staff-composer': { icon: 'staff', color: '#fbbf24', on: '#1a1405', blurb: 'Write songs on the musical staff and hear them play.', fact: 'Most used' },
  midimusic: { icon: 'midi', color: '#3b82f6', on: '#fff', blurb: 'Plug in a keyboard and play 140+ instruments, learn songs, jam with a beat.', fact: '140+ instruments' },
  daw: { icon: 'daw', color: '#f43f5e', on: '#fff', blurb: 'Mix loops, record your voice and make full songs.', fact: 'Full songs' },
  looper: { icon: 'looper', color: '#14b8a6', on: '#042f2e', blurb: 'Record loops of your voice or instrument and stack up to 24 layers.', fact: '24 layers' },
  chromeextra: { icon: 'chrome', color: '#f1f5f9', on: '#0b0f19', blurb: 'Song Maker, Kandinsky, Shared Piano and Rhythm experiments.' },
  soundblocks: { icon: 'blocks', color: '#f97316', on: '#1a0a00', blurb: 'Snap sound blocks together into a song.' },
  'beat-machine': { icon: 'beat', color: '#a3e635', on: '#1a2e05', blurb: 'Program drum beats on a pad grid.' },
  typebeat: { icon: 'type', color: '#f472b6', on: '#2a0416', blurb: 'Your computer keyboard becomes a drum kit.' },
  'rhythm-rockstars': { icon: 'rock', color: '#8b5cf6', on: '#fff', blurb: 'Play rhythms in time and level up.' },
  'staff-wars': { icon: 'wars', color: '#6366f1', on: '#fff', blurb: 'Blast notes on the staff before they reach you.' },
  'music-symbol-match': { icon: 'match', color: '#38bdf8', on: '#082f49', blurb: 'Match music symbols to their names.' },
  worldmusic: { icon: 'world', color: '#10b981', on: '#022c22', blurb: 'Visit 50 places and hear their real music.', isNew: true },
  'solfege-trainer': { icon: 'solfege', color: '#d946ef', on: '#2a0430', blurb: 'Sing and hear do, re, mi.' },
  'dynamic-ears': { icon: 'dynamic', color: '#22d3ee', on: '#083344', blurb: 'Hear loud and soft: piano, forte and more.' },
  'instrument-zoo': { icon: 'zoo', color: '#facc15', on: '#1a1405', blurb: 'Meet the instruments and hear them.' },
  metronome: { icon: 'metro', color: '#ef4444', on: '#fff', blurb: 'Keep a steady beat.' },
  'tempo-tapper': { icon: 'tap', color: '#818cf8', on: '#1e1b4b', blurb: 'Tap along to find the speed of a song.' },
  tuner: { icon: 'tuner', color: '#22c55e', on: '#052e16', blurb: 'Tune your instrument with the microphone.' },
};

/** The featured carousel, in order (Staff Composer first). */
const SLIDES: { id: string; art: keyof typeof SLIDE_ART; cta: string }[] = [
  { id: 'staff-composer', art: 'staff', cta: 'Open Staff Composer' },
  { id: 'midimusic', art: 'midi', cta: 'Play MIDI MUSIC' },
  { id: 'daw', art: 'daw', cta: 'Open the studio' },
  { id: 'looper', art: 'looper', cta: 'Start looping' },
];

/** The four big cards at the top of "Make music", then the rest as rows. */
const MAKE_BIG = ['staff-composer', 'midimusic', 'daw', 'looper'];
const SECTIONS: { key: string; title: string; note: string; dot: string; ids: string[]; two?: boolean; teacher?: boolean }[] = [
  { key: 'make', title: 'Make music', note: 'Write it, play it, record it, loop it.', dot: '#f97316', ids: ['chromeextra', 'soundblocks', 'beat-machine', 'typebeat'], two: true },
  { key: 'games', title: 'Play a game', note: 'Level up your rhythm and note reading.', dot: '#8b5cf6', ids: ['rhythm-rockstars', 'staff-wars', 'music-symbol-match'] },
  { key: 'practice', title: 'Practice & explore', note: 'Train your ears and hear music from around the world.', dot: '#10b981', ids: ['worldmusic', 'solfege-trainer', 'dynamic-ears', 'instrument-zoo'], two: true },
  { key: 'teacher', title: 'Teacher tools', note: 'Quick class helpers for the smartboard and rehearsal.', dot: '#94a3b8', ids: ['metronome', 'tempo-tapper', 'tuner'], teacher: true },
];

const titleOf = (id: string) => entryById(id)?.title ?? id;
const toolStyle = (id: string) => ({ '--c': LOOK[id].color, '--on': LOOK[id].on }) as React.CSSProperties;

const Icon: React.FC<{ name: string }> = ({ name }) => (
  <svg className="ml-ic" viewBox="0 0 72 80" aria-hidden="true" focusable="false">
    <use href={`#ml-${name}`} />
  </svg>
);

const ArrowIcon = () => (
  <svg viewBox="0 0 18 18" aria-hidden="true" focusable="false">
    <path d="M4 9h10M10 5l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** Snow piled along the bottom of the page while the holiday theme is on. */
const SNOWDRIFT = (
  <svg viewBox="0 0 1200 60" preserveAspectRatio="none" className="ml-snow" aria-hidden="true">
    <path d="M0 34 C120 10 240 40 360 26 C480 12 600 38 720 24 C840 10 960 36 1080 22 C1140 15 1180 20 1200 24 L1200 60 L0 60 Z" fill="#e2e8f0" />
    <path d="M0 44 C150 30 300 52 450 40 C600 28 750 50 900 38 C1020 29 1120 40 1200 36 L1200 60 L0 60 Z" fill="#f8fafc" />
  </svg>
);

export const MusicLabLanding: React.FC<MusicLabLandingProps> = ({
  onSelectApp,
  openTool,
  onOpenTool,
  onSwitchTool,
  studentSession,
  onOpenClassroom,
  onOpenEdLaw,
  onOpenAvatar,
}) => {
  // Holiday lights and snow (/suite/holiday.js): on only between its dates, off again from New Year's Day.
  const holiday = useHoliday();
  const [slide, setSlide] = useState(0);
  const thumbsRef = useRef<HTMLDivElement>(null);
  const swipeX = useRef<number | null>(null);

  /**
   * Every card is a real link (so it can be opened in a new tab or bookmarked). A plain click is handled here,
   * without leaving the page; a click with Ctrl / Cmd / Shift, or a middle click, is left to the browser.
   */
  const link = (id: string) => {
    const entry = entryById(id);
    const isApp = id === 'big-staff' || (!!entry && 'app' in entry.to && !isToolId(id));
    const href =
      id === 'big-staff'
        ? urlForRoute({ app: 'staff-composer', bigStaff: true, tool: null })
        : entry
          ? 'path' in entry.to
            ? hrefForEntry(entry)
            : isToolId(id)
              ? urlForRoute({ app: 'hub', bigStaff: false, tool: id })
              : urlForRoute({ app: id as MusicLabAppId, bigStaff: false, tool: null })
          : '/';
    return {
      href,
      onClick: (e: React.MouseEvent) => {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        if (isToolId(id)) onOpenTool(id);
        else if (isApp) onSelectApp(id as MusicLabAppId);
      },
    };
  };

  /** Links for an entry: app and tool cards stay on the page; separate sites (MIDI MUSIC, Looper...) are plain links. */
  const linkProps = (id: string) => {
    const entry = entryById(id);
    return entry && 'path' in entry.to ? { href: hrefForEntry(entry) } : link(id);
  };

  const recent = readRecentTools(studentSession)
    .map((id) => entryById(id))
    .filter((e): e is LabEntry => !!e && !!LOOK[e.id]);

  const go = (i: number, focusThumb = false) => {
    const n = (i + SLIDES.length) % SLIDES.length;
    setSlide(n);
    if (focusThumb) thumbsRef.current?.querySelectorAll<HTMLButtonElement>('button')[n]?.focus();
  };

  const onThumbKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); go(slide + 1, true); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(slide - 1, true); }
    else if (e.key === 'Home') { e.preventDefault(); go(0, true); }
    else if (e.key === 'End') { e.preventDefault(); go(SLIDES.length - 1, true); }
  };

  /** A big card: the four most-used makers. */
  const bigCard = (id: string) => {
    const t = LOOK[id];
    return (
      <a key={id} {...linkProps(id)} className="ml-fav" style={toolStyle(id)} data-holiday-frost>
        <div className="hd">
          <Icon name={`i-${t.icon}`} />
          {t.fact && <span className="meta"><span className="ml-chip">{t.fact}</span></span>}
        </div>
        <div className="txt">
          <h3>{titleOf(id)}</h3>
          <p>{t.blurb}</p>
        </div>
        <div className="ft">
          <span className="ml-open">Open <ArrowIcon /></span>
        </div>
      </a>
    );
  };

  /** A compact row for everything else. */
  const rowCard = (id: string, verb: string) => {
    const t = LOOK[id];
    return (
      <a key={id} {...linkProps(id)} className="ml-row" style={toolStyle(id)}>
        <Icon name={`i-${t.icon}`} />
        <div>
          <div className="nm">
            <h3>{titleOf(id)}</h3>
            {t.isNew && <span className="ml-chip new">NEW</span>}
          </div>
          <p>{t.blurb}</p>
        </div>
        <span className="ml-open">{verb} <ArrowIcon /></span>
      </a>
    );
  };

  const current = SLIDES[slide];

  return (
    <div className="ml">
      {/* The icon drawings, used below with <use href="#ml-i-…">: fixed SVG written for this page, no user input. */}
      <svg className="ml-sprite" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: ICON_SPRITE }} />

      <header className={`ml-top${holiday.active ? ' is-holiday' : ''}`}>
        <div className="ml-wrap">
          <h1 className="ml-brand" aria-label="Mr. Arthur's Music Lab">
            <Icon name="logo" />
            <span className="ml-wm" aria-hidden="true">
              <small>Mr. Arthur&apos;s</small>
              <b>Music Lab</b>
            </span>
          </h1>
          <div className="ml-acct">
            <button type="button" className="ml-avatar" onClick={onOpenAvatar} aria-label="Show a bigger picture of Mr. Arthur" title="Click to view Mr. Arthur">
              <MrArthurAvatarImg size={96} alt="" />
            </button>
            <button
              type="button"
              onClick={onOpenClassroom}
              className={`ml-signin${studentSession ? ' is-in' : ''}`}
              title={studentSession ? `Signed in as ${studentSession.firstName}: click to see your saved songs or log out` : 'Student Sign In'}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                <circle cx="8" cy="5" r="3" fill="currentColor" />
                <path d="M2 15c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5Z" fill="currentColor" />
              </svg>
              {studentSession ? <span>{studentSession.firstName}</span> : <span><span className="long">Student </span>Sign In</span>}
            </button>
          </div>
        </div>
      </header>

      <main className="ml-main ml-wrap">
        <div className="ml-hello">
          <h2>
            What are we making <span>today?</span>
          </h2>
          {holiday.active && (
            <div className="ml-pill" role="note" aria-label="Happy Holidays">
              <span className="tag">Holidays</span>
              <span className="txt"><b>Happy Holidays!</b> Search the DAW loops for &ldquo;holiday&rdquo; or &ldquo;jingle&rdquo;.</span>
              <a {...link('daw')}>Make a holiday song</a>
              {window.mraHoliday?.snowAllowed() && (
                <button type="button" aria-pressed={holiday.snowOn} onClick={() => holiday.setSnow(!holiday.snowOn)} title={holiday.snowOn ? 'Stop the snow' : 'Let it snow'}>
                  ❄ {holiday.snowOn ? 'Snow: on' : 'Snow: off'}
                </button>
              )}
            </div>
          )}
        </div>

        {studentSession && (
          <div className="ml-welcome">
            <i aria-hidden="true" />
            Welcome, {studentSession.firstName}! Your work saves automatically.
          </div>
        )}

        {/* Continue where you left off: the last tools this signed-in student opened on this device */}
        {studentSession && recent.length > 0 && (
          <section className="ml-recent" aria-labelledby="ml-recent-h">
            <h2 id="ml-recent-h">Continue where you left off</h2>
            <ul>
              {recent.map((entry) => (
                <li key={entry.id}>
                  <a {...linkProps(entry.id)}>
                    <Icon name={`i-${LOOK[entry.id].icon}`} />
                    {entry.title}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Featured carousel: Staff Composer first, then three more to flip through */}
        <section
          className="ml-feat"
          aria-roledescription="carousel"
          aria-label="Featured tools"
          style={{ '--c': LOOK[current.id].color } as React.CSSProperties}
        >
          <div
            className="ml-slides"
            onPointerDown={(e) => { if (e.pointerType !== 'mouse') swipeX.current = e.clientX; }}
            onPointerUp={(e) => {
              if (swipeX.current === null) return;
              const dx = e.clientX - swipeX.current;
              swipeX.current = null;
              if (Math.abs(dx) > 60) go(slide + (dx < 0 ? 1 : -1));
            }}
            onPointerCancel={() => { swipeX.current = null; }}
          >
            {SLIDES.map((s, i) => {
              const t = LOOK[s.id];
              const on = i === slide;
              return (
                <div
                  key={s.id}
                  className={`ml-slide${on ? ' is-on' : ''}`}
                  role="group"
                  aria-roledescription="slide"
                  aria-label={`${i + 1} of ${SLIDES.length}: ${titleOf(s.id)}`}
                  aria-hidden={!on}
                  style={toolStyle(s.id)}
                >
                  <div className="ml-lead">
                    <Icon name={`i-${t.icon}`} />
                    <div className="ml-chips">
                      {i === 0 && (
                        <span className="ml-starthere">
                          <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                            <path d="M8 1.2l2 4.3 4.7.5-3.5 3.2 1 4.6L8 11.4l-4.2 2.4 1-4.6L1.3 6l4.7-.5Z" fill="#fbbf24" stroke="#0b0f19" strokeWidth="1.4" strokeLinejoin="round" />
                          </svg>
                          Start here
                        </span>
                      )}
                      {t.fact && <span className="ml-chip hot">{t.fact}</span>}
                    </div>
                    <h3>{titleOf(s.id)}</h3>
                    <p>{t.blurb}</p>
                    <div className="ml-acts">
                      <a {...linkProps(s.id)} className="ml-btn primary" tabIndex={on ? undefined : -1}>
                        {s.cta} <ArrowIcon />
                      </a>
                      {s.id === 'staff-composer' && (
                        <a {...link('big-staff')} className="ml-btn ghost" tabIndex={on ? undefined : -1}>
                          <b>Big Staff</b> <small>Easy mode</small>
                        </a>
                      )}
                    </div>
                  </div>
                  <div className="ml-screen" aria-hidden="true" dangerouslySetInnerHTML={{ __html: SLIDE_ART[s.art] }} />
                </div>
              );
            })}
          </div>

          <div className="ml-ctrl">
            <button type="button" className="ml-arrow" onClick={() => go(slide - 1)} aria-label="Previous featured tool">
              <ChevronLeft />
            </button>
            <div className="ml-thumbs" ref={thumbsRef} role="group" aria-label="Choose a featured tool" onKeyDown={onThumbKey}>
              {SLIDES.map((s, i) => (
                <button
                  key={s.id}
                  type="button"
                  className="ml-thumb"
                  aria-current={i === slide}
                  aria-label={`Show ${titleOf(s.id)}`}
                  tabIndex={i === slide ? 0 : -1}
                  onClick={() => go(i)}
                >
                  <Icon name={`i-${LOOK[s.id].icon}`} />
                  <span aria-hidden="true">{titleOf(s.id)}</span>
                </button>
              ))}
            </div>
            <button type="button" className="ml-arrow" onClick={() => go(slide + 1)} aria-label="Next featured tool">
              <ChevronRight />
            </button>
            <span className="ml-count" aria-live="polite">
              {slide + 1} / {SLIDES.length}
            </span>
          </div>
        </section>

        {SECTIONS.map((sec) => (
          <section key={sec.key} className={`ml-sec${sec.teacher ? ' ml-teacher' : ''}`} aria-labelledby={`ml-h-${sec.key}`} style={{ '--d': sec.dot } as React.CSSProperties}>
            <div className="ml-sh">
              <h2 id={`ml-h-${sec.key}`}>{sec.title}</h2>
              <p>{sec.note}</p>
            </div>
            {sec.key === 'make' && <div className="ml-dock">{MAKE_BIG.map(bigCard)}</div>}
            <div className={`ml-list${sec.two ? ' two' : ''}`}>
              {sec.ids.map((id) => rowCard(id, sec.key === 'games' ? 'Play' : 'Open'))}
            </div>
          </section>
        ))}
      </main>

      {/* Footer with NY Ed Law § 2-d & Parents' Bill of Rights */}
      <footer className="ml-foot">
        <div className="ml-wrap">
          <div className="fb">
            <Icon name="logo" />
            Mr. Arthur&apos;s Music Lab
          </div>
          <ul>
            <li>
              <button type="button" onClick={onOpenEdLaw}>
                <ShieldCheck aria-hidden="true" />
                NY Ed Law § 2-d &amp; Parents&apos; Bill of Rights
              </button>
            </li>
            <li>
              <a href="/educators/">
                <GraduationCap aria-hidden="true" />
                For Educators: Curriculum &amp; Standards
              </a>
            </li>
            <li>
              <a href="/Dentichorus/index.html" target="_blank" rel="noopener noreferrer">
                Denti Chorus
              </a>
            </li>
          </ul>
          <p className="credit">
            <span>Free music tools for Mr. Arthur&apos;s students.</span>
            <span>
              Instrument sounds: MusyngKite soundfont,{' '}
              <a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noopener noreferrer">
                CC BY-SA 3.0
              </a>
            </span>
          </p>
        </div>
      </footer>

      {holiday.active && SNOWDRIFT}

      {/* Classroom Tool Box Modal: each tool has its own address (/?app=metronome ...) */}
      <LazyClassroomToolBoxModal
        isOpen={openTool !== null}
        onClose={() => onOpenTool(null)}
        initialTool={openTool || 'tempo-tapper'}
        onToolChange={onSwitchTool}
      />
    </div>
  );
};
