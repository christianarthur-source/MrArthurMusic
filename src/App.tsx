import React, { useState, useEffect, useCallback, useRef } from 'react';
import { DialogBehavior } from './components/Modal';
import { alertDialog } from './components/AppDialogs';
import { isDialogOpen } from './utils/keyGuard';
import {
  AccidentalType,
  ArticulationType,
  CountingMode,
  DynamicMarking,
  InstrumentDefinition,
  NoteDuration,
  NoteItem,
  NoteLabelMode,
  Pitch,
  Score,
  SelectionState,
  Track,
  UiMode,
  ViewLayout,
  VoltaEnding,
  THEME_TRACK_FX_FIRST,
  THEME_TRACK_FX_MELODIC,
  THEME_TRACK_FX_DRUMS,
} from './types/music';
import { DrumKitType, SAMPLE_CDN_UNAVAILABLE_EVENT } from './audio/acousticSamples';
import { DEFAULT_BLANK_SCORE, createEmptyMeasure } from './data/templates';
import { getItemDuration, getMeasureCapacity, getSelectedMeasureIndices, insertNoteAtBeat, cleanMeasureRests, shiftPitchByDiatonicSteps } from './utils/musicMath';
import { soundEngine, armAudioWarmUp } from './audio/soundEngine';
import {
  webMidiService,
  MidiDeviceInfo,
  getDrumPitchForSound,
  getDrumSoundForPitch,
} from './audio/webMidiService';
import { DrumGroove } from './data/drumGrooves';
import { MusicLabLanding, MusicLabAppId } from './components/MusicLabLanding';
import { LazyClassroomToolBoxModal } from './components/tools/LazyClassroomToolBoxModal';
import type { ToolId } from './components/tools/ClassroomToolBoxModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { lazyModal } from './components/lazyModal';
// Staff Composer's editor pieces live in one file that downloads only when the editor is opened,
// so the landing page does not carry them.
const editorPart = () => import('./components/staffComposerParts');
const TransportBar = React.lazy(() => editorPart().then((m) => ({ default: m.TransportBar as React.ComponentType<React.ComponentProps<typeof m.TransportBar>> })));
const ScoreRenderer = React.lazy(() => editorPart().then((m) => ({ default: m.ScoreRenderer as React.ComponentType<React.ComponentProps<typeof m.ScoreRenderer>> })));
const RhythmicPalette = React.lazy(() => editorPart().then((m) => ({ default: m.RhythmicPalette as React.ComponentType<React.ComponentProps<typeof m.RhythmicPalette>> })));
const FloatingToolPalette = React.lazy(() => editorPart().then((m) => ({ default: m.FloatingToolPalette as React.ComponentType<React.ComponentProps<typeof m.FloatingToolPalette>> })));
const FullScreenMiniPalette = React.lazy(() => editorPart().then((m) => ({ default: m.FullScreenMiniPalette as React.ComponentType<React.ComponentProps<typeof m.FullScreenMiniPalette>> })));
const TrackStrip = React.lazy(() => editorPart().then((m) => ({ default: m.TrackStrip as React.ComponentType<React.ComponentProps<typeof m.TrackStrip>> })));
const VirtualPiano = React.lazy(() => editorPart().then((m) => ({ default: m.VirtualPiano as React.ComponentType<React.ComponentProps<typeof m.VirtualPiano>> })));
// Windows: each downloads the first time it is opened, then stays mounted as before.
const HelpModal = lazyModal(() => import('./components/HelpModal').then((m) => ({ default: m.HelpModal })));
const EdLawPrivacyModal = lazyModal(() => import('./components/EdLawPrivacyModal').then((m) => ({ default: m.EdLawPrivacyModal })));
const ClassroomModal = lazyModal(() => import('./components/ClassroomModal').then((m) => ({ default: m.ClassroomModal })));
const InstrumentModal = lazyModal(() => import('./components/InstrumentModal').then((m) => ({ default: m.InstrumentModal })));
const DrumBeatsModal = lazyModal(() => import('./components/DrumBeatsModal').then((m) => ({ default: m.DrumBeatsModal })));
const TemplatesModal = lazyModal(() => import('./components/TemplatesModal').then((m) => ({ default: m.TemplatesModal })));
const EnsembleTemplatesModal = lazyModal(() => import('./components/EnsembleTemplatesModal').then((m) => ({ default: m.EnsembleTemplatesModal })));
const ShareModal = lazyModal(() => import('./components/ShareModal').then((m) => ({ default: m.ShareModal })));
const TransposeModal = lazyModal(() => import('./components/TransposeModal').then((m) => ({ default: m.TransposeModal })));
const PrintView = React.lazy(() => import('./components/PrintView').then((m) => ({ default: m.PrintView })));
const ThanksgivingThemeOverlay = React.lazy(() => import('./components/ThanksgivingThemeOverlay').then((m) => ({ default: m.ThanksgivingThemeOverlay })));
// The other tools load only when opened, so the hub and Staff Composer start faster.
const RhythmRockStarsApp = React.lazy(() => import('./rhythm-rockstars/RhythmRockStarsApp'));
const BeatMachineApp = React.lazy(() => import('./beat-machine/App'));
const DawApp = React.lazy(() => import('./daw/App').then((m) => ({ default: m.DawApp })));
const StaffWarsApp = React.lazy(() => import('./staff-wars/StaffWarsApp').then((m) => ({ default: m.StaffWarsApp })));

const ToolLoading = () => (
  <div className="min-h-screen bg-[#0B0F19] flex items-center justify-center text-slate-300 font-sans">
    <div className="flex items-center gap-3 text-lg">
      <span className="h-5 w-5 rounded-full border-2 border-slate-500 border-t-amber-400 animate-spin" />
      Loading…
    </div>
  </div>
);
import { ShieldCheck, Plus, Play, Square } from 'lucide-react';
import { EighthNoteUIIcon, RestUIIcon } from './components/NotationSymbols';
import { StudentSession, getSavedStudentSession, saveStudentProject, saveStudentSession, setPendingJoinCode } from './utils/classroomApi';
import { containsProfanity } from './utils/profanityFilter';
import { MrArthurAvatarImg } from './components/MrArthurAvatarImg';
import { createShortLink, fetchShortLink } from './utils/shortLinkService';
import { recordRecentTool } from './labCatalog';
import { RouteState, goHomeInHistory, hasShareParams, isBigStaffLocation, pushRoute, readUrlParam, replaceRoute, routeFromLocation, titleForRoute } from './routes';

// True when a loaded value has the minimum shape the editor needs (at least one staff with measures).
function isScoreShape(raw: unknown): raw is Score {
  const s = raw as Score | null;
  return (
    !!s &&
    typeof s === 'object' &&
    Array.isArray(s.tracks) &&
    s.tracks.some((t) => t && typeof t === 'object' && Array.isArray(t.measures) && t.measures.length > 0)
  );
}

// Fills in anything missing so a damaged or hand-edited score can't crash the editor.
function repairScoreShape(raw: Score): Score {
  if (!isScoreShape(raw)) return JSON.parse(JSON.stringify(DEFAULT_BLANK_SCORE));
  const blank = DEFAULT_BLANK_SCORE;
  const copy: Score = JSON.parse(JSON.stringify(raw));
  if (typeof copy.id !== 'string' || !copy.id) copy.id = blank.id;
  if (typeof copy.title !== 'string') copy.title = blank.title;
  if (typeof copy.composer !== 'string') copy.composer = blank.composer;
  if (typeof copy.tempo !== 'number' || !Number.isFinite(copy.tempo)) copy.tempo = blank.tempo;
  copy.tempo = Math.min(208, Math.max(40, copy.tempo));
  const ts = copy.timeSignature;
  if (!Array.isArray(ts) || ts.length !== 2 || !(ts[0] > 0) || !(ts[1] > 0)) copy.timeSignature = [...blank.timeSignature];
  if (typeof copy.keySignature !== 'string') copy.keySignature = blank.keySignature;
  const blankTrack = blank.tracks[0];
  copy.tracks = copy.tracks
    .filter((t) => t && typeof t === 'object' && Array.isArray(t.measures) && t.measures.length > 0)
    .map((t, idx) => ({
      ...t,
      id: typeof t.id === 'string' && t.id ? t.id : `track-${idx + 1}`,
      name: typeof t.name === 'string' ? t.name : `Track ${idx + 1}`,
      instrumentId: t.instrumentId || blankTrack.instrumentId,
      clef: t.clef || blankTrack.clef,
      volume: typeof t.volume === 'number' && Number.isFinite(t.volume) ? t.volume : blankTrack.volume,
      muted: Boolean(t.muted),
      soloed: Boolean(t.soloed),
      measures: t.measures.map((m, mi) => ({
        ...(m && typeof m === 'object' ? m : {}),
        id: m && typeof m.id === 'string' && m.id ? m.id : `m-${idx + 1}-${mi + 1}`,
        items: m && Array.isArray(m.items) ? m.items.filter((it) => it && typeof it === 'object') : [],
      })),
    }));
  return copy;
}

const STAFF_DRAFT_KEY = 'mrarthur_staff_draft_v1';
const OLD_STAFF_DRAFT_KEY = 'noteflight_jr_score_v3';

// The staff score saved on this device, so a refresh doesn't lose it. Skipped when the page
// was opened from a share link, which loads its own score.
function loadStaffDraft(): Score {
  const blank = (): Score => JSON.parse(JSON.stringify(DEFAULT_BLANK_SCORE));
  try {
    const params = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams((window.location.hash || '').replace(/^#/, ''));
    const fromLink = ['s', 'link', 'share', 'score'].some((k) => params.has(k) || hashParams.has(k));
    if (fromLink) return blank();
    const raw = localStorage.getItem(STAFF_DRAFT_KEY) ?? localStorage.getItem(OLD_STAFF_DRAFT_KEY);
    if (!raw) return blank();
    const parsed = JSON.parse(raw);
    return isScoreShape(parsed) ? sanitizeLoadedScore(parsed) : blank();
  } catch {
    return blank();
  }
}

function sanitizeLoadedScore(raw: Score): Score {
  const copy: Score = repairScoreShape(raw);
  if (containsProfanity(copy.title || '')) {
    copy.title = 'My Composition';
  }
  if (containsProfanity(copy.composer || '')) {
    copy.composer = 'Student Composer';
  }
  if (Array.isArray(copy.tracks)) {
    copy.tracks.forEach((t, idx) => {
      if (containsProfanity(t.name || '')) {
        t.name = `Track ${idx + 1}`;
      }
      t.measures?.forEach((m) => {
        m.items?.forEach((it) => {
          if (it.lyric && containsProfanity(it.lyric)) {
            it.lyric = undefined;
          }
        });
      });
    });
  }
  return copy;
}

export function checkIsBigStaffUrl(): boolean {
  return isBigStaffLocation();
}

const UNDO_HISTORY_LIMIT = 100;

export default function App() {
  // Current active sub-application in Mr. Arthur's Music Lab
  const [currentApp, setCurrentApp] = useState<MusicLabAppId>(() => routeFromLocation().app);
  // A shared link (?s=abc) is fetched from the server on page load: say so while waiting, and say so if it fails.
  const [shareStatus, setShareStatus] = useState<'loading' | 'missing' | null>(() => {
    try {
      const slug = readUrlParam(window.location, 's', 'link') ?? readUrlParam(window.location, 'share', 'score');
      return slug && slug.trim().length > 0 && slug.trim().length <= 16 ? 'loading' : null;
    } catch {
      return null;
    }
  });
  // A Tool Box tool open on the landing page (its address is /?app=metronome and so on).
  const [landingTool, setLandingTool] = useState<ToolId | null>(() => routeFromLocation().tool);

  // Score state (ALWAYS default to just a single treble clef staff with NO NOTES)
  // (or the score left on this device before a refresh)
  const [score, setScore] = useState<Score>(loadStaffDraft);

  // Undo / Redo history
  const [history, setHistory] = useState<Score[]>(() => [JSON.parse(JSON.stringify(score))]);
  const [historyIndex, setHistoryIndex] = useState<number>(0);

  // Selection state (itemIndex: -1 means full measure is selected)
  const [selection, setSelection] = useState<SelectionState | null>({
    trackIndex: 0,
    measureIndex: 0,
    itemIndex: 0,
  });

  // Cursor / Select mode (default to false so note addition works immediately upon clicking staff)
  const [isSelectMode, setIsSelectMode] = useState<boolean>(false);

  // Measure clipboard for copy/paste (supports multi-measure copy/paste)
  const [measureClipboard, setMeasureClipboard] = useState<NoteItem[][] | null>(null);

  // UI Mode: simple (easy) if opened via Big Staff shortcut, otherwise standard
  const [uiMode, setUiMode] = useState<UiMode>(() => (checkIsBigStaffUrl() ? 'simple' : 'standard'));

  // View Layout ('vertical' page view vs 'horizontal' auto-scroll view) & Full Screen state
  const [viewLayout, setViewLayout] = useState<ViewLayout>('vertical');
  const [isFullScreen, setIsFullScreen] = useState<boolean>(false);
  const [fullScreenZoom, setFullScreenZoom] = useState<number>(1.35);

  // Big Staff mode state (K/1st grade single-bar view with next-bar peek)
  const [isBigStaff, setIsBigStaff] = useState<boolean>(() => checkIsBigStaffUrl());
  const [bigStaffMeasureIndex, setBigStaffMeasureIndex] = useState<number>(0);
  const [bigStaffZoom, setBigStaffZoom] = useState<number>(1.45);

  // Profanity filter alert banner state
  const [profanityAlert, setProfanityAlert] = useState<string | null>(null);
  // Shown once if the instrument sound files cannot be downloaded (some school networks block them).
  const [soundNotice, setSoundNotice] = useState(false);
  // Audio is warmed up (and the keep-alive loop runs) only while the Staff Composer editor is open.
  useEffect(() => {
    if (currentApp !== 'staff-composer') return;
    const disarm = armAudioWarmUp();
    return () => {
      disarm();
      soundEngine.stopKeepAlive();
    };
  }, [currentApp]);
  useEffect(() => {
    const show = () => setSoundNotice(true);
    window.addEventListener(SAMPLE_CDN_UNAVAILABLE_EVENT, show);
    return () => window.removeEventListener(SAMPLE_CDN_UNAVAILABLE_EVENT, show);
  }, []);
  const profanityTimerRef = useRef<number | null>(null);

  const triggerProfanityAlert = useCallback((fieldLabel: string) => {
    setProfanityAlert(
      `School-appropriate language required: Inappropriate or suggestive words/phrases are not permitted in ${fieldLabel}.`
    );
    if (profanityTimerRef.current) {
      window.clearTimeout(profanityTimerRef.current);
    }
    profanityTimerRef.current = window.setTimeout(() => {
      setProfanityAlert(null);
    }, 4500);
  }, []);

  // Active palette modifiers
  const [activeDuration, setActiveDuration] = useState<NoteDuration>(0.25);
  const [isRestMode, setIsRestMode] = useState<boolean>(false);
  const [isDotted, setIsDotted] = useState<boolean>(false);
  const [isTied, setIsTied] = useState<boolean>(false);
  const [isTriplet, setIsTriplet] = useState<boolean>(false);
  const [activeAccidental, setActiveAccidental] = useState<AccidentalType>(null);
  const [activeArticulation, setActiveArticulation] = useState<ArticulationType>(null);
  const [activeDynamic, setActiveDynamic] = useState<DynamicMarking>(null);

  // Pedagogical options
  const [noteLabelMode, setNoteLabelMode] = useState<NoteLabelMode>(() => (checkIsBigStaffUrl() ? 'letters' : 'off'));
  const [boomwhackerColors, setBoomwhackerColors] = useState<boolean>(() => checkIsBigStaffUrl());
  const [countingMode, setCountingMode] = useState<CountingMode>('off');
  const showPitchNames = noteLabelMode !== 'off';
  const showBeatCounters = countingMode !== 'off';

  // Transport & Audio State
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [metronome, setMetronome] = useState<boolean>(true);
  const [countIn, setCountIn] = useState<boolean>(() => {
    try {
      return localStorage.getItem('staff_composer_count_in') === 'true';
    } catch {
      return false;
    }
  });
  const [countInStatus, setCountInStatus] = useState<{ isCountIn: boolean; beat: number } | null>(null);
  const [isTransposeModalOpen, setIsTransposeModalOpen] = useState<boolean>(false);
  const [isLoopingMeasure, setIsLoopingMeasure] = useState<boolean>(false);
  const [playheadPosition, setPlayheadPosition] = useState<{
    measureIndex: number;
    beatFraction: number;
  } | null>(null);
  const [activePlayingNoteIds, setActivePlayingNoteIds] = useState<Set<string>>(new Set());

  // UI state
  const [isMixerOpen, setIsMixerOpen] = useState<boolean>(false);
  const [isPianoOpen, setIsPianoOpen] = useState<boolean>(false);
  const [isInstrumentModalOpen, setIsInstrumentModalOpen] = useState<boolean>(false);
  const [isDrumBeatsModalOpen, setIsDrumBeatsModalOpen] = useState<boolean>(false);
  const [isTemplatesModalOpen, setIsTemplatesModalOpen] = useState<boolean>(false);
  const [isEnsembleTemplatesModalOpen, setIsEnsembleTemplatesModalOpen] = useState<boolean>(false);
  const [isToolBoxModalOpen, setIsToolBoxModalOpen] = useState<boolean>(false);
  const [toolBoxInitialTool, setToolBoxInitialTool] = useState<ToolId>('tempo-tapper');
  const [isHelpModalOpen, setIsHelpModalOpen] = useState<boolean>(false);
  const [isEdLawModalOpen, setIsEdLawModalOpen] = useState<boolean>(false);
  const [isPrintView, setIsPrintView] = useState<boolean>(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState<boolean>(false);
  // A teacher's invite link (?join=CODE) opens sign-in with the class code filled in. The code is
  // taken out of the address bar so it isn't left in history or copied along with a song link.
  const [isClassroomModalOpen, setIsClassroomModalOpen] = useState<boolean>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const join = params.get('join');
      if (!join) return false;
      setPendingJoinCode(join);
      params.delete('join');
      const q = params.toString();
      window.history.replaceState(window.history.state, '', window.location.pathname + (q ? `?${q}` : '') + window.location.hash);
      return true;
    } catch {
      return false;
    }
  });
  const [openInTeacherMode, setOpenInTeacherMode] = useState<boolean>(false);
  const [isAvatarOpen, setIsAvatarOpen] = useState<boolean>(false);
  const [shareUrl, setShareUrl] = useState<string>('');
  const [isGeneratingShareLink, setIsGeneratingShareLink] = useState<boolean>(false);
  const [lastSavedTime, setLastSavedTime] = useState<string | null>('just now');
  const [midiDevices, setMidiDevices] = useState<MidiDeviceInfo[]>(() => webMidiService.getConnectedDevices());

  // Secret "adminbaby" and "secret" keyboard shortcut tracking (only active when Mr. Arthur's avatar is enlarged)
  const adminKeyBufferRef = useRef<string>('');
  const secretKeyBufferRef = useRef<string>('');
  const [isSecretTheme, setIsSecretTheme] = useState<boolean>(false);

  // Student Login & Teacher Project Editing State
  const [studentSession, setStudentSession] = useState<StudentSession | null>(() =>
    getSavedStudentSession()
  );
  // Each tool keeps its own class-account song id, so saving in one tool can never
  // write over a song that belongs to another. currentProjectId is Staff Composer's.
  const [currentProjectId, setCurrentProjectId] = useState<string | null>(null);
  const [beatProjectId, setBeatProjectId] = useState<string | null>(null);
  const [dawProjectId, setDawProjectId] = useState<string | null>(null);
  const [beatMachineLoadedSong, setBeatMachineLoadedSong] = useState<any>(null);
  const [dawLoadedProject, setDawLoadedProject] = useState<any>(null);
  const [editingAsTeacher, setEditingAsTeacher] = useState<{
    teacherPin: string;
    studentName: string;
    studentId: string;
  } | null>(null);
  const [cloudSaveStatus, setCloudSaveStatus] = useState<
    'idle' | 'saving' | 'saved' | 'untitled' | 'device-only'
  >('idle');
  // Bumped to try the class-account save again after it could not reach the server.
  const [staffSaveRetry, setStaffSaveRetry] = useState(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Sync browser Fullscreen API state with isFullScreen
  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement && isFullScreen) {
        setIsFullScreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [isFullScreen]);

  const handleEnterFullScreen = useCallback(() => {
    setIsFullScreen(true);
    try {
      if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
    } catch {
      // ignore if blocked by iframe permissions
    }
  }, []);

  const handleExitFullScreen = useCallback(() => {
    setIsFullScreen(false);
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    } catch {
      // ignore
    }
  }, []);

  // Which part of the Music Lab is showing, kept in a ref so the navigation helpers below stay stable.
  const appRef = useRef<MusicLabAppId>(currentApp);
  appRef.current = currentApp;

  const enterBigStaff = useCallback(() => {
    setUiMode('simple');
    setBoomwhackerColors(true);
    setNoteLabelMode('letters');
    setIsSelectMode(false);
    setIsBigStaff(true);
    setBigStaffMeasureIndex(0);
    setCurrentApp('staff-composer');
  }, []);

  const handleSelectApp = useCallback((app: MusicLabAppId) => {
    soundEngine.playWelcomeChime();
    // Each tool gets its own history entry, so the browser Back button returns to where the student was.
    const route: RouteState = { app: app === 'big-staff' ? 'staff-composer' : app, bigStaff: app === 'big-staff', tool: null };
    pushRoute(route, appRef.current === 'hub');
    setLandingTool(null);
    if (app === 'big-staff') {
      enterBigStaff();
      return;
    }
    setCurrentApp(app);
  }, [enterBigStaff]);

  const handleBackToHub = useCallback(() => {
    setIsBigStaff(false);
    setLandingTool(null);
    // Steps back in history when the student came from the landing page, so the button and Back agree.
    // In that case the popstate handler below does the switch.
    if (!goHomeInHistory()) setCurrentApp('hub');
  }, []);

  // Opening or closing a Tool Box tool on the landing page (/?app=metronome and so on).
  const handleLandingTool = useCallback((tool: ToolId | null) => {
    if (tool) {
      pushRoute({ app: 'hub', bigStaff: false, tool }, true);
      setLandingTool(tool);
    } else {
      setLandingTool(null);
      goHomeInHistory();
    }
  }, []);
  const handleLandingToolSwitch = useCallback((tool: ToolId) => {
    replaceRoute({ app: 'hub', bigStaff: false, tool });
    setLandingTool(tool);
  }, []);

  // Browser Back / Forward: show whatever the address now says. Share links load their own song on page
  // load, so for those the page is simply reloaded.
  useEffect(() => {
    const onPop = () => {
      if (hasShareParams()) {
        window.location.reload();
        return;
      }
      const route = routeFromLocation();
      setLandingTool(route.tool);
      if (route.bigStaff) {
        enterBigStaff();
        return;
      }
      setIsBigStaff(false);
      setCurrentApp(route.app);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [enterBigStaff]);

  // "Continue where you left off" on the landing page: remember the last tools a signed-in student opened.
  useEffect(() => {
    if (landingTool) recordRecentTool(studentSession, landingTool);
    else if (currentApp !== 'hub') recordRecentTool(studentSession, currentApp);
  }, [currentApp, landingTool, studentSession]);

  // Every page title reads "Tool Name · Mr. Arthur's Music Lab".
  useEffect(() => {
    document.title = titleForRoute({ app: currentApp, bigStaff: isBigStaff, tool: landingTool });
  }, [currentApp, isBigStaff, landingTool]);

  // Tells page-wide extras which tool is open (the holiday snow stays off in the DAW and Beat Machine).
  useEffect(() => {
    document.documentElement.setAttribute('data-lab-app', currentApp);
  }, [currentApp]);

  // Switching between Big Staff and the normal staff inside Staff Composer keeps the address in step,
  // so a refresh or a copied link opens the view the student is looking at (not a stale one).
  useEffect(() => {
    if (currentApp !== 'staff-composer' || hasShareParams()) return;
    const inUrl = routeFromLocation();
    if (inUrl.app === 'staff-composer' && inUrl.bigStaff !== isBigStaff) {
      replaceRoute({ app: 'staff-composer', bigStaff: isBigStaff, tool: null });
    }
  }, [currentApp, isBigStaff]);

  // Leaving a tool stops its sound: a Staff Composer song must not keep playing behind the landing page.
  const lastAppRef = useRef<MusicLabAppId>(currentApp);
  useEffect(() => {
    if (lastAppRef.current === currentApp) return;
    lastAppRef.current = currentApp;
    soundEngine.stopPlayback();
    setIsPlaying(false);
    setPlayheadPosition(null);
    setCountInStatus(null);
    setActivePlayingNoteIds(new Set());
    if (currentApp !== 'staff-composer') {
      setIsFullScreen(false);
      try {
        if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
      } catch {
        // ignore
      }
    }
  }, [currentApp]);

  // Load shared score/song from URL query params or hash on mount
  useEffect(() => {
    if (checkIsBigStaffUrl()) {
      setCurrentApp('staff-composer');
      setUiMode('simple');
      setBoomwhackerColors(true);
      setNoteLabelMode('letters');
      setIsSelectMode(false);
      setIsBigStaff(true);
      setBigStaffMeasureIndex(0);
    }

    const params = new URLSearchParams(window.location.search);
    let hashParams: URLSearchParams | null = null;
    if (window.location.hash) {
      const hashContent = window.location.hash.replace(/^#/, '');
      hashParams = new URLSearchParams(hashContent);
    }

    const shortSlug = params.get('s') || params.get('link') || hashParams?.get('s') || hashParams?.get('link');

    // 1. If short slug is detected (<= 16 characters), fetch from Supabase
    if (shortSlug && shortSlug.trim().length <= 16) {
      fetchShortLink(shortSlug.trim()).then((record) => {
        if (!record || !record.payload) {
          setShareStatus('missing');
          return;
        }
        setShareStatus(null);
        const app = record.app_type;
        if (app === 'beat-machine') {
          setBeatProjectId(null);
          setBeatMachineLoadedSong(record.payload);
          setCurrentApp('beat-machine');
        } else if (app === 'daw') {
          setDawProjectId(null);
          setDawLoadedProject(record.payload);
          setCurrentApp('daw');
        } else {
          // Staff Composer
          const data = record.payload;
          if (data.score) {
            const cleanScore = sanitizeLoadedScore(data.score);
            setScore(cleanScore);
            setHistory([JSON.parse(JSON.stringify(cleanScore))]);
            setHistoryIndex(0);
          }
          if (data.uiMode) setUiMode(data.uiMode);
          if (data.isBigStaff !== undefined) {
            setIsBigStaff(Boolean(data.isBigStaff));
            if (data.isBigStaff) {
              setBigStaffMeasureIndex(0);
            }
          }
          if (data.viewLayout) setViewLayout(data.viewLayout);
          if (data.noteLabelMode) {
            setNoteLabelMode(data.noteLabelMode);
          } else if (data.showPitchNames !== undefined) {
            setNoteLabelMode(data.showPitchNames ? 'letters' : 'off');
          }
          if (data.boomwhackerColors !== undefined) setBoomwhackerColors(data.boomwhackerColors);
          if (data.countingMode) {
            setCountingMode(data.countingMode);
          } else if (data.showBeatCounters !== undefined) {
            setCountingMode(data.showBeatCounters ? 'numbers' : 'off');
          }
          if (data.metronome !== undefined) setMetronome(data.metronome);
          setCurrentApp('staff-composer');
        }
      }).catch((e) => {
        console.error('Failed to load short link', e);
        setShareStatus('missing');
      });
      return;
    }

    // 2. Legacy long Base64 URL parameter loading
    let shareParam = params.get('share') || params.get('score') || hashParams?.get('share') || hashParams?.get('score');
    if (shareParam) {
      // If someone passed short slug in share parameter
      if (shareParam.length <= 16) {
        fetchShortLink(shareParam).then((record) => {
          if (record?.payload?.score) {
            const cleanScore = sanitizeLoadedScore(record.payload.score);
            setScore(cleanScore);
            setHistory([JSON.parse(JSON.stringify(cleanScore))]);
            setHistoryIndex(0);
            setCurrentApp('staff-composer');
            setShareStatus(null);
          } else {
            setShareStatus('missing');
          }
        }).catch(() => setShareStatus('missing'));
        return;
      }

      try {
        // A "+" in an old long link may have been read as a space by the browser: put it back.
        const jsonStr = decodeURIComponent(escape(atob(shareParam.replace(/ /g, '+'))));
        const data = JSON.parse(jsonStr);
        if (data.score) {
          const cleanScore = sanitizeLoadedScore(data.score);
          setScore(cleanScore);
          setHistory([JSON.parse(JSON.stringify(cleanScore))]);
          setHistoryIndex(0);
        }
        if (data.uiMode) setUiMode(data.uiMode);
        if (data.viewLayout) setViewLayout(data.viewLayout);
        if (data.noteLabelMode) {
          setNoteLabelMode(data.noteLabelMode);
        } else if (data.showPitchNames !== undefined) {
          setNoteLabelMode(data.showPitchNames ? 'letters' : 'off');
        }
        if (data.boomwhackerColors !== undefined) setBoomwhackerColors(data.boomwhackerColors);
        if (data.countingMode) {
          setCountingMode(data.countingMode);
        } else if (data.showBeatCounters !== undefined) {
          setCountingMode(data.showBeatCounters ? 'numbers' : 'off');
        }
        if (data.metronome !== undefined) setMetronome(data.metronome);
      } catch (e) {
        console.error('Failed to load shared score', e);
        setShareStatus('missing');
      }
    }
  }, []);

  const handleShare = useCallback(async () => {
    const shareData = {
      score,
      uiMode,
      isBigStaff,
      viewLayout,
      noteLabelMode,
      showPitchNames,
      boomwhackerColors,
      countingMode,
      showBeatCounters,
      metronome,
    };

    let fallbackUrl = '';
    try {
      const jsonStr = JSON.stringify(shareData);
      const encoded = btoa(unescape(encodeURIComponent(jsonStr)));
      fallbackUrl = `${window.location.origin}${window.location.pathname}?app=staff-composer&share=${encodeURIComponent(encoded)}`;
    } catch (e) {
      console.error('Failed to generate fallback share link', e);
    }

    // Do NOT set long fallbackUrl initially so the user is never exposed to giant URLs while short link generates
    setShareUrl('');
    setIsShareModalOpen(true);
    setIsGeneratingShareLink(true);

    try {
      const res = await createShortLink('staff-composer', score.title, shareData);
      if (res?.shortUrl) {
        setShareUrl(res.shortUrl);
        navigator.clipboard.writeText(res.shortUrl).catch(() => {});
      } else if (fallbackUrl) {
        setShareUrl(fallbackUrl);
        navigator.clipboard.writeText(fallbackUrl).catch(() => {});
      }
    } catch (e) {
      console.error('Failed to generate short link', e);
      if (fallbackUrl) {
        setShareUrl(fallbackUrl);
        navigator.clipboard.writeText(fallbackUrl).catch(() => {});
      }
    } finally {
      setIsGeneratingShareLink(false);
    }
  }, [score, uiMode, isBigStaff, viewLayout, noteLabelMode, showPitchNames, boomwhackerColors, countingMode, showBeatCounters, metronome]);

  // Auto-save to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STAFF_DRAFT_KEY, JSON.stringify(score));
      localStorage.removeItem(OLD_STAFF_DRAFT_KEY);
      setLastSavedTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    } catch {
      setLastSavedTime(null); // storage blocked or full: don't claim it was saved
    }
  }, [score]);

  const currentAppRef = useRef(currentApp);
  currentAppRef.current = currentApp;
  const staffSaveTimerRef = useRef<number | undefined>(undefined);
  const staffSaveInFlightRef = useRef(false);
  const staffSaveQueuedRef = useRef(false);
  const currentProjectIdRef = useRef(currentProjectId);
  currentProjectIdRef.current = currentProjectId;
  const inStaffComposer = currentApp === 'staff-composer';

  // Title-triggered server auto-save when a student is logged in (or teacher is editing a student project)
  useEffect(() => {
    const activeTarget = editingAsTeacher
      ? {
          studentId: editingAsTeacher.studentId,
          isTeacher: true,
          teacherPin: editingAsTeacher.teacherPin,
        }
      : studentSession
      ? {
          studentId: studentSession.id,
          pin: studentSession.pin,
          isTeacher: false,
        }
      : null;

    // Only Staff Composer (and the landing page in front of it) saves the staff score.
    // A save already waiting on its timer is left alone so leaving the tool doesn't drop it.
    if (currentAppRef.current !== 'staff-composer' && currentAppRef.current !== 'hub') return;

    if (!activeTarget) {
      window.clearTimeout(staffSaveTimerRef.current);
      setCloudSaveStatus('idle');
      return;
    }

    const cleanTitle = (score.title || '').trim();
    const isDefaultUntitled =
      !cleanTitle ||
      cleanTitle.toLowerCase() === 'my composition' ||
      cleanTitle.toLowerCase() === 'untitled';

    if (isDefaultUntitled) {
      window.clearTimeout(staffSaveTimerRef.current);
      setCloudSaveStatus('untitled');
      return;
    }

    setCloudSaveStatus('saving');
    window.clearTimeout(staffSaveTimerRef.current);
    staffSaveTimerRef.current = window.setTimeout(() => {
      // One save at a time: while a first save (no project id yet) is still in flight, a second
      // one would be sent without the id and create a duplicate song. Queue it and re-run after.
      if (staffSaveInFlightRef.current) {
        staffSaveQueuedRef.current = true;
        return;
      }
      staffSaveInFlightRef.current = true;
      saveStudentProject({
        studentId: activeTarget.studentId,
        pin: activeTarget.pin,
        isTeacher: activeTarget.isTeacher,
        teacherPin: activeTarget.teacherPin,
        projectId: currentProjectId,
        title: cleanTitle,
        score,
        appType: 'staff-composer',
      })
        .then((res) => {
          if (res.saved && res.project) {
            // Ignore the id if the student has moved on to a different song since this save was sent.
            if (res.project.id !== currentProjectId && currentProjectIdRef.current === currentProjectId) {
              setCurrentProjectId(res.project.id);
            }
            if (res.offline) {
              // No connection: the song is only in this browser. Say so, and keep trying.
              setCloudSaveStatus('device-only');
              window.setTimeout(() => setStaffSaveRetry((n) => n + 1), 20000);
            } else {
              setCloudSaveStatus('saved');
            }
          } else {
            setCloudSaveStatus('untitled');
          }
        })
        .catch(() => {
          setCloudSaveStatus('device-only');
        })
        .finally(() => {
          staffSaveInFlightRef.current = false;
          if (staffSaveQueuedRef.current) {
            staffSaveQueuedRef.current = false;
            setStaffSaveRetry((n) => n + 1);
          }
        });
    }, 600);
  }, [score, studentSession, editingAsTeacher, currentProjectId, inStaffComposer, staffSaveRetry]);

  useEffect(() => {
    const retry = () => setStaffSaveRetry((n) => n + 1);
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, []);

  // Floating Tool Palette visibility state (triggers when scrolled down past the standard top palette)
  const [isFloatingPaletteVisible, setIsFloatingPaletteVisible] = useState<boolean>(false);
  const standardPaletteAnchorRef = useRef<HTMLDivElement | null>(null);

  // Track scroll position on #staff-composer-main-scroll or window
  useEffect(() => {
    const scrollContainer = document.getElementById('staff-composer-main-scroll');
    const handleScroll = () => {
      if (isFullScreen) {
        setIsFloatingPaletteVisible(false);
        return;
      }

      if (standardPaletteAnchorRef.current) {
        const rect = standardPaletteAnchorRef.current.getBoundingClientRect();
        // If bottom of standard palette is scrolled out of view (above the viewport), show floating palette
        setIsFloatingPaletteVisible(rect.bottom < 60);
      } else if (scrollContainer) {
        setIsFloatingPaletteVisible(scrollContainer.scrollTop > 180);
      }
    };

    if (scrollContainer) {
      scrollContainer.addEventListener('scroll', handleScroll, { passive: true });
    }
    window.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      if (scrollContainer) {
        scrollContainer.removeEventListener('scroll', handleScroll);
      }
      window.removeEventListener('scroll', handleScroll);
    };
  }, [isFullScreen]);

  // Keep metronome state synced with audio engine dynamically during playback
  useEffect(() => {
    soundEngine.setMetronome(metronome);
  }, [metronome]);

  // Keep live track mix (volume faders, stereo pan, mute/solo, and studio FX) synced during playback
  useEffect(() => {
    soundEngine.updateLiveTrackMix(score);
  }, [score]);

  // Push score change to undo history
  const pushScoreState = useCallback(
    (newScore: Score) => {
      setHistory((prev) => {
        const next = prev.slice(0, historyIndex + 1);
        const withNew = [...next, JSON.parse(JSON.stringify(newScore))];
        // Keep the most recent ~100 undo steps so a long session does not grow without limit.
        return withNew.length > UNDO_HISTORY_LIMIT ? withNew.slice(withNew.length - UNDO_HISTORY_LIMIT) : withNew;
      });
      setHistoryIndex((prev) => Math.min(prev + 1, UNDO_HISTORY_LIMIT - 1));
      setScore(newScore);
    },
    [historyIndex]
  );

  const handleUndo = useCallback(() => {
    if (historyIndex > 0) {
      setHistoryIndex((idx) => idx - 1);
      setScore(JSON.parse(JSON.stringify(history[historyIndex - 1])));
    }
  }, [history, historyIndex]);

  const handleRedo = useCallback(() => {
    if (historyIndex < history.length - 1) {
      setHistoryIndex((idx) => idx + 1);
      setScore(JSON.parse(JSON.stringify(history[historyIndex + 1])));
    }
  }, [history, historyIndex]);

  // Handle cursor/measure/note selection (supports Shift-click multi-measure selection range)
  const handleSelect = useCallback(
    (newState: SelectionState | null, isShiftKey?: boolean) => {
      if (!newState) {
        setSelection(null);
        return;
      }

      if (newState.itemIndex === -1) {
        if (isShiftKey && selection) {
          const currentIndices = getSelectedMeasureIndices(selection);
          const anchor = currentIndices.length > 0 ? currentIndices[0] : selection.measureIndex;
          const start = Math.min(anchor, newState.measureIndex);
          const end = Math.max(anchor, newState.measureIndex);
          const range: number[] = [];
          for (let i = start; i <= end; i++) {
            range.push(i);
          }
          setSelection({
            trackIndex: newState.trackIndex,
            measureIndex: newState.measureIndex,
            itemIndex: -1,
            selectedMeasureIndices: range,
          });
          return;
        }

        setSelection({
          trackIndex: newState.trackIndex,
          measureIndex: newState.measureIndex,
          itemIndex: -1,
          selectedMeasureIndices: [newState.measureIndex],
        });
        return;
      }

      setSelection(newState);
    },
    [selection]
  );

  // Copy Measure(s)
  const handleCopyMeasure = useCallback(() => {
    if (!selection || selection.itemIndex !== -1) return;
    const track = score.tracks[selection.trackIndex];
    if (!track) return;
    const measureIndices = getSelectedMeasureIndices(selection);
    if (measureIndices.length === 0) return;

    const copied: NoteItem[][] = [];
    for (const mIdx of measureIndices) {
      const m = track.measures[mIdx];
      if (m) {
        copied.push(JSON.parse(JSON.stringify(m.items)));
      }
    }
    if (copied.length > 0) {
      setMeasureClipboard(copied);
    }
  }, [score.tracks, selection]);

  // Paste Measure(s)
  const handlePasteMeasure = useCallback(() => {
    if (!selection || selection.itemIndex !== -1 || !measureClipboard || measureClipboard.length === 0) return;
    const nextScore: Score = JSON.parse(JSON.stringify(score));
    const track = nextScore.tracks[selection.trackIndex];
    if (!track) return;

    const startMeasure = selection.measureIndex;

    measureClipboard.forEach((measureItems, offset) => {
      const targetIdx = startMeasure + offset;
      while (track.measures.length <= targetIdx) {
        nextScore.tracks.forEach((t) => {
          t.measures.push(createEmptyMeasure(nextScore.timeSignature));
        });
      }
      const targetMeasure = track.measures[targetIdx];
      if (targetMeasure) {
        targetMeasure.items = JSON.parse(JSON.stringify(measureItems));
      }
    });

    pushScoreState(nextScore);

    const pastedIndices = measureClipboard.map((_, i) => startMeasure + i);
    setSelection({
      trackIndex: selection.trackIndex,
      measureIndex: startMeasure,
      itemIndex: -1,
      selectedMeasureIndices: pastedIndices,
    });
  }, [measureClipboard, pushScoreState, score, selection]);

  // Move Measure Left
  const handleMoveMeasureLeft = useCallback(() => {
    if (!selection || selection.itemIndex !== -1 || selection.measureIndex <= 0) return;
    const mIdx = selection.measureIndex;
    const nextScore: Score = JSON.parse(JSON.stringify(score));
    nextScore.tracks.forEach((track) => {
      const temp = track.measures[mIdx];
      track.measures[mIdx] = track.measures[mIdx - 1];
      track.measures[mIdx - 1] = temp;
    });
    pushScoreState(nextScore);
    setSelection({ ...selection, measureIndex: mIdx - 1 });
  }, [pushScoreState, score, selection]);

  // Move Measure Right
  const handleMoveMeasureRight = useCallback(() => {
    if (!selection || selection.itemIndex !== -1) return;
    const mIdx = selection.measureIndex;
    const maxM = score.tracks[0]?.measures.length || 0;
    if (mIdx >= maxM - 1) return;

    const nextScore: Score = JSON.parse(JSON.stringify(score));
    nextScore.tracks.forEach((track) => {
      const temp = track.measures[mIdx];
      track.measures[mIdx] = track.measures[mIdx + 1];
      track.measures[mIdx + 1] = temp;
    });
    pushScoreState(nextScore);
    setSelection({ ...selection, measureIndex: mIdx + 1 });
  }, [pushScoreState, score, selection]);

  // Insert or Replace Note / Rest at targeted measure & item
  const handleNoteInsertOrUpdate = useCallback(
    (
      trackIndex: number,
      measureIndex: number,
      itemIndex: number,
      pitch?: Pitch,
      targetBeat?: number,
      isDragUpdate?: boolean,
      originalPitch?: Pitch
    ) => {
      const nextScore: Score = JSON.parse(JSON.stringify(score));
      const track = nextScore.tracks[trackIndex];
      if (!track) return;
      const measure = track.measures[measureIndex];
      if (!measure) return;

      const capacity = getMeasureCapacity(nextScore.timeSignature);

      // If dragging an existing note to a new pitch, update its pitch in place (preserving chords)
      if (isDragUpdate && itemIndex >= 0 && itemIndex < measure.items.length && pitch) {
        const existing = measure.items[itemIndex];
        if (existing.type === 'note') {
          const existingPitches =
            existing.pitches && existing.pitches.length > 0
              ? existing.pitches
              : existing.pitch
              ? [existing.pitch]
              : [];

          if (originalPitch && existingPitches.length > 1) {
            let replaced = false;
            const updatedPitches = existingPitches.map((ep) => {
              if (!replaced && ep.step === originalPitch.step && ep.octave === originalPitch.octave) {
                replaced = true;
                return pitch;
              }
              return ep;
            });
            // Deduplicate identical pitches
            const uniquePitches = updatedPitches.filter(
              (up, idx, arr) =>
                arr.findIndex((x) => x.step === up.step && x.octave === up.octave) === idx
            );
            existing.pitches = uniquePitches;
            existing.pitch = uniquePitches[0];
          } else {
            existing.pitch = pitch;
            existing.pitches = [pitch];
          }
          pushScoreState(nextScore);
          return;
        }
      }

      // If in selection mode and updating existing note in place
      if (isSelectMode && itemIndex >= 0 && itemIndex < measure.items.length && pitch) {
        const existing = measure.items[itemIndex];
        if (existing.type === 'note') {
          const existingPitches =
            existing.pitches && existing.pitches.length > 0
              ? existing.pitches
              : existing.pitch
              ? [existing.pitch]
              : [];

          const isDuplicate = existingPitches.some(
            (ep) => ep.step === pitch.step && ep.octave === pitch.octave
          );

          if (!isDuplicate) {
            existing.pitches = [...existingPitches, pitch];
            existing.pitch = existing.pitches[0];
          } else {
            existing.pitch = pitch;
            existing.pitches = [pitch];
          }
          pushScoreState(nextScore);
          return;
        }
      }

      const newItem: NoteItem = {
        id: 'n_' + Math.random().toString(36).substring(2, 9),
        type: (isRestMode || !pitch ? 'rest' : 'note') as 'note' | 'rest',
        pitch: isRestMode ? undefined : pitch,
        pitches: isRestMode || !pitch ? undefined : [pitch],
        duration: activeDuration,
        isDotted: isDotted,
        isTied: isTied,
        isTriplet: isTriplet,
        articulation: isRestMode ? null : activeArticulation,
        dynamic: isRestMode ? null : activeDynamic,
      };

      if (targetBeat !== undefined) {
        // Direct timeline-based insertion: places note directly at target beat,
        // forming chords if a note already exists at that beat!
        measure.items = insertNoteAtBeat(measure.items, newItem, targetBeat, capacity);
      } else {
        let priorBeat = 0;
        for (let i = 0; i < itemIndex && i < measure.items.length; i++) {
          priorBeat += getItemDuration(measure.items[i]);
        }
        measure.items = insertNoteAtBeat(measure.items, newItem, priorBeat, capacity);
      }

      pushScoreState(nextScore);

      // Automatically disable dynamic marking after a note is placed so subsequent notes don't inherit it
      if (activeDynamic) {
        setActiveDynamic(null);
      }

      const newlyAddedIdx = measure.items.findIndex((it) => it.id === newItem.id);
      setSelection({
        trackIndex,
        measureIndex,
        itemIndex: newlyAddedIdx >= 0 ? newlyAddedIdx : 0,
      });
    },
    [
      isSelectMode,
      activeDuration,
      isRestMode,
      isDotted,
      isTied,
      isTriplet,
      activeArticulation,
      activeDynamic,
      pushScoreState,
      score,
    ]
  );

  // Change Note Duration (also updates the currently selected note if in Cursor Select mode)
  const handleChangeDuration = useCallback(
    (d: NoteDuration) => {
      setActiveDuration(d);
      setIsRestMode(false);
      if (isSelectMode && selection && selection.itemIndex >= 0) {
        const nextScore: Score = JSON.parse(JSON.stringify(score));
        const measure = nextScore.tracks[selection.trackIndex]?.measures[selection.measureIndex];
        const item = measure?.items[selection.itemIndex];
        if (measure && item) {
          item.duration = d;
          const capacity = getMeasureCapacity(nextScore.timeSignature);
          measure.items = cleanMeasureRests(measure.items, capacity);
          pushScoreState(nextScore);
        }
      }
    },
    [isSelectMode, selection, score, pushScoreState]
  );

  // UI Mode change handler
  const handleChangeUiMode = useCallback(
    (mode: UiMode) => {
      setUiMode(mode);
      try {
        // Nothing reads this key; it was renamed from a third-party product name (the old key is simply no longer written).
        localStorage.setItem('mrarthur_staff_uimode', mode);
      } catch {
        // ignore
      }
      if (mode === 'simple') {
        setNoteLabelMode('letters');
        setBoomwhackerColors(true);
        setIsSelectMode(false);
        if (activeDuration < 0.125) {
          setActiveDuration(0.25);
        }
      } else {
        // Standard & Advanced: show regular black notes, not labeled in color
        setNoteLabelMode('off');
        setBoomwhackerColors(false);
        setIsBigStaff(false);
      }
    },
    [activeDuration]
  );

  // Big Staff toggle handler (activates simple mode, Boomwhacker rainbow notes, letters)
  const handleToggleBigStaff = useCallback(() => {
    setIsBigStaff((prev) => {
      const next = !prev;
      if (next) {
        setUiMode('simple');
        setBoomwhackerColors(true);
        setNoteLabelMode('letters');
        setIsSelectMode(false);
        if (selection && selection.measureIndex >= 0) {
          setBigStaffMeasureIndex(selection.measureIndex);
        } else {
          setBigStaffMeasureIndex(0);
        }
      }
      return next;
    });
  }, [selection]);

  // Auto-advance Big Staff measure view during playback
  useEffect(() => {
    if (isBigStaff && playheadPosition && playheadPosition.measureIndex !== bigStaffMeasureIndex) {
      const measureCount = Math.max(...score.tracks.map((t) => t.measures.length), 1);
      if (playheadPosition.measureIndex < measureCount) {
        setBigStaffMeasureIndex(playheadPosition.measureIndex);
      }
    }
  }, [isBigStaff, playheadPosition, bigStaffMeasureIndex, score.tracks]);

  // Red "Reset" handler: erases ALL notes in ALL instruments and shows a totally blank staff
  const handleReset = useCallback(() => {
    soundEngine.stopPlayback();
    setIsPlaying(false);
    setPlayheadPosition(null);
    setActivePlayingNoteIds(new Set());

    const ts = score.timeSignature || [4, 4];
    const blankScore: Score = {
      id: 'score_' + Math.random().toString(36).substring(2, 9),
      title: 'My Composition',
      composer: 'Student Composer',
      tempo: score.tempo || 108,
      timeSignature: ts,
      keySignature: 'C',
      tracks: [
        {
          id: 'track_treble_1',
          name: 'Treble Staff',
          instrumentId: 'piano_treble',
          clef: 'treble',
          volume: 0.85,
          muted: false,
          soloed: false,
          measures: [
            createEmptyMeasure(ts),
            createEmptyMeasure(ts),
            createEmptyMeasure(ts),
            createEmptyMeasure(ts),
          ],
        },
      ],
    };

    pushScoreState(blankScore);
    setSelection({
      trackIndex: 0,
      measureIndex: 0,
      itemIndex: 0,
    });
  }, [pushScoreState, score.tempo, score.timeSignature]);

  // Toggle Dotted handler (updates currently selected note immediately)
  const handleToggleDotted = useCallback(() => {
    // Computed from current state (not inside a state updater): updaters must be pure, and
    // pushing to the undo history from one ran twice under React StrictMode.
    const nextVal = !isDotted;
    setIsDotted(nextVal);
    {
      if (selection && selection.itemIndex >= 0) {
        const nextScore: Score = JSON.parse(JSON.stringify(score));
        const measure = nextScore.tracks[selection.trackIndex]?.measures[selection.measureIndex];
        const item = measure?.items[selection.itemIndex];
        if (measure && item) {
          item.isDotted = nextVal;
          const capacity = getMeasureCapacity(nextScore.timeSignature);
          measure.items = cleanMeasureRests(measure.items, capacity);
          pushScoreState(nextScore);
        }
      }
    }
  }, [isDotted, selection, score, pushScoreState]);

  // Toggle Tie handler
  const handleToggleTied = useCallback(() => {
    // Computed from current state (not inside a state updater): updaters must be pure, and
    // pushing to the undo history from one ran twice under React StrictMode.
    const nextVal = !isTied;
    setIsTied(nextVal);
    {
      if (selection && selection.itemIndex >= 0) {
        const nextScore: Score = JSON.parse(JSON.stringify(score));
        const item =
          nextScore.tracks[selection.trackIndex]?.measures[selection.measureIndex]?.items[selection.itemIndex];
        if (item && item.type === 'note') {
          item.isTied = nextVal;
          pushScoreState(nextScore);
        }
      }
    }
  }, [isTied, selection, score, pushScoreState]);

  // Toggle Glissando on the selected note (Advanced mode): slides from that note to the next note.
  // Like Flat/Noteflight, it is applied to the first note of the slide rather than set as an input mode.
  const handleToggleGliss = useCallback(() => {
    if (!selection || selection.itemIndex < 0) return;
    const nextScore: Score = JSON.parse(JSON.stringify(score));
    const item =
      nextScore.tracks[selection.trackIndex]?.measures[selection.measureIndex]?.items[selection.itemIndex];
    if (!item || item.type !== 'note') return;
    if (item.isGliss) delete item.isGliss;
    else item.isGliss = true;
    pushScoreState(nextScore);
  }, [selection, score, pushScoreState]);

  // Change Accidental handler (updates currently selected note immediately + plays preview)
  const handleChangeAccidental = useCallback(
    (acc: AccidentalType) => {
      setActiveAccidental(acc);
      if (selection && selection.itemIndex >= 0) {
        const nextScore: Score = JSON.parse(JSON.stringify(score));
        const track = nextScore.tracks[selection.trackIndex];
        const item = track?.measures[selection.measureIndex]?.items[selection.itemIndex];
        if (item && item.type === 'note') {
          if (item.pitch) item.pitch.accidental = acc;
          if (item.pitches && item.pitches.length > 0) {
            item.pitches[item.pitches.length - 1].accidental = acc;
          }
          pushScoreState(nextScore);
          const previewPitches =
            item.pitches && item.pitches.length > 0
              ? item.pitches
              : item.pitch
              ? [item.pitch]
              : [];
          if (previewPitches.length > 0 && track) {
            soundEngine.playNotePreview(previewPitches, track.instrumentId, 0.35, nextScore.keySignature);
          }
        }
      }
    },
    [selection, score, pushScoreState]
  );

  // Toggle Triplet handler
  const handleToggleTriplet = useCallback(() => {
    // Computed from current state (not inside a state updater): updaters must be pure, and
    // pushing to the undo history from one ran twice under React StrictMode.
    const nextVal = !isTriplet;
    setIsTriplet(nextVal);
    {
      if (selection && selection.itemIndex >= 0) {
        const nextScore: Score = JSON.parse(JSON.stringify(score));
        const measure = nextScore.tracks[selection.trackIndex]?.measures[selection.measureIndex];
        const item = measure?.items[selection.itemIndex];
        if (measure && item) {
          item.isTriplet = nextVal;
          const capacity = getMeasureCapacity(nextScore.timeSignature);
          measure.items = cleanMeasureRests(measure.items, capacity);
          pushScoreState(nextScore);
        }
      }
    }
  }, [isTriplet, selection, score, pushScoreState]);

  // Change Articulation handler
  const handleChangeArticulation = useCallback(
    (art: ArticulationType) => {
      setActiveArticulation(art);
      if (selection && selection.itemIndex >= 0) {
        const nextScore: Score = JSON.parse(JSON.stringify(score));
        const item =
          nextScore.tracks[selection.trackIndex]?.measures[selection.measureIndex]?.items[selection.itemIndex];
        if (item && item.type === 'note') {
          item.articulation = art;
          pushScoreState(nextScore);
        }
      }
    },
    [selection, score, pushScoreState]
  );

  // Change Dynamic handler: sets/toggles dynamic on selected note and automatically disables tool
  const handleChangeDynamic = useCallback(
    (dyn: DynamicMarking) => {
      if (selection && selection.itemIndex >= 0) {
        const nextScore: Score = JSON.parse(JSON.stringify(score));
        const item =
          nextScore.tracks[selection.trackIndex]?.measures[selection.measureIndex]?.items[selection.itemIndex];
        if (item) {
          item.dynamic = item.dynamic === dyn ? null : dyn;
          pushScoreState(nextScore);
        }
        // Automatically disable dynamic marking right after applying to the selected note
        setActiveDynamic(null);
      } else {
        // Arm dynamic marking for the next note placed on staff (or toggle off if re-clicked)
        setActiveDynamic((prev) => (prev === dyn ? null : dyn));
      }
    },
    [selection, score, pushScoreState]
  );

  // Measure Repeat Start / End / Whole Measure / Whole Song / Clear handlers
  const handleToggleRepeatStart = useCallback(() => {
    const measureIdx = selection?.measureIndex ?? 0;
    const trackIdx = selection?.trackIndex ?? 0;
    const nextScore: Score = JSON.parse(JSON.stringify(score));
    const currentVal = Boolean(nextScore.tracks[trackIdx]?.measures[measureIdx]?.repeatStart);
    nextScore.tracks.forEach((t) => {
      if (t.measures[measureIdx]) {
        t.measures[measureIdx].repeatStart = !currentVal;
      }
    });
    pushScoreState(nextScore);
  }, [selection, score, pushScoreState]);

  const handleToggleRepeatEnd = useCallback(() => {
    const measureIdx = selection?.measureIndex ?? 0;
    const trackIdx = selection?.trackIndex ?? 0;
    const nextScore: Score = JSON.parse(JSON.stringify(score));
    const currentVal = Boolean(nextScore.tracks[trackIdx]?.measures[measureIdx]?.repeatEnd);
    nextScore.tracks.forEach((t) => {
      if (t.measures[measureIdx]) {
        t.measures[measureIdx].repeatEnd = !currentVal;
      }
    });
    pushScoreState(nextScore);
  }, [selection, score, pushScoreState]);

  // Toggle 1st or 2nd ending (volta bracket) on the selected measure
  const handleToggleEnding = useCallback(
    (ending: 1 | 2) => {
      const measureIdx = selection?.measureIndex ?? 0;
      const trackIdx = selection?.trackIndex ?? 0;
      const nextScore: Score = JSON.parse(JSON.stringify(score));
      const currentVal = nextScore.tracks[trackIdx]?.measures[measureIdx]?.ending;
      const newVal = currentVal === ending ? null : ending;
      nextScore.tracks.forEach((t) => {
        if (t.measures[measureIdx]) {
          t.measures[measureIdx].ending = newVal;
          // When adding 1st ending, ensure repeatEnd is placed if not already set
          if (newVal === 1 && !t.measures[measureIdx].repeatEnd) {
            t.measures[measureIdx].repeatEnd = true;
          }
        }
      });
      pushScoreState(nextScore);
    },
    [selection, score, pushScoreState]
  );

  const handleToggleRepeatMeasure = useCallback(() => {
    const measureIdx = selection?.measureIndex ?? 0;
    const trackIdx = selection?.trackIndex ?? 0;
    const nextScore: Score = JSON.parse(JSON.stringify(score));
    const m = nextScore.tracks[trackIdx]?.measures[measureIdx];
    const bothSet = Boolean(m?.repeatStart && m?.repeatEnd);
    nextScore.tracks.forEach((t) => {
      if (t.measures[measureIdx]) {
        t.measures[measureIdx].repeatStart = !bothSet;
        t.measures[measureIdx].repeatEnd = !bothSet;
      }
    });
    pushScoreState(nextScore);
  }, [selection, score, pushScoreState]);

  const handleRepeatWholeSong = useCallback(() => {
    const nextScore: Score = JSON.parse(JSON.stringify(score));
    nextScore.tracks.forEach((t) => {
      if (t.measures.length > 0) {
        t.measures[0].repeatStart = true;
        t.measures[t.measures.length - 1].repeatEnd = true;
      }
    });
    pushScoreState(nextScore);
  }, [score, pushScoreState]);

  const handleClearAllRepeats = useCallback(() => {
    const nextScore: Score = JSON.parse(JSON.stringify(score));
    nextScore.tracks.forEach((t) => {
      t.measures.forEach((m) => {
        m.repeatStart = false;
        m.repeatEnd = false;
        m.ending = null;
      });
    });
    pushScoreState(nextScore);
  }, [score, pushScoreState]);

  const handleUpdateSelectedNoteLyric = useCallback(
    (lyric: string, advanceNext?: boolean) => {
      if (!selection || selection.itemIndex < 0) return;
      if (containsProfanity(lyric)) {
        triggerProfanityAlert('lyrics');
        return;
      }
      const nextScore: Score = JSON.parse(JSON.stringify(score));
      const track = nextScore.tracks[selection.trackIndex];
      const measure = track?.measures[selection.measureIndex];
      const item = measure?.items[selection.itemIndex];
      if (item && item.type === 'note') {
        item.lyric = lyric.trim() ? lyric.trim() : undefined;
        pushScoreState(nextScore);
      }
      if (advanceNext && track) {
        const items = measure?.items || [];
        if (selection.itemIndex < items.length - 1) {
          setSelection({ ...selection, itemIndex: selection.itemIndex + 1 });
        } else if (selection.measureIndex < track.measures.length - 1) {
          setSelection({
            ...selection,
            measureIndex: selection.measureIndex + 1,
            itemIndex: 0,
          });
        }
      }
    },
    [selection, score, pushScoreState, triggerProfanityAlert]
  );

  // Play audio preview
  const handlePlayPreview = useCallback(
    (pitch: Pitch | Pitch[], instrumentId?: any) => {
      const inst = instrumentId || score.tracks[selection?.trackIndex || 0]?.instrumentId || 'piano_treble';
      soundEngine.playNotePreview(pitch, inst, 0.4, score.keySignature);
    },
    [score.tracks, score.keySignature, selection?.trackIndex]
  );

  // Transpose all notes in selected measure(s) by diatonic steps
  const handleTransposeMeasure = useCallback(
    (trackIndex: number, measureIndices: number[], diatonicDelta: number) => {
      if (diatonicDelta === 0) return;
      const nextScore: Score = JSON.parse(JSON.stringify(score));
      const track = nextScore.tracks[trackIndex];
      if (!track) return;

      const previewPitches: Pitch[] = [];

      measureIndices.forEach((mIdx) => {
        const measure = track.measures[mIdx];
        if (!measure) return;

        measure.items.forEach((item) => {
          if (item.type === 'note') {
            if (item.pitches && item.pitches.length > 0) {
              item.pitches = item.pitches.map((p) =>
                shiftPitchByDiatonicSteps(p, diatonicDelta)
              );
              item.pitch = item.pitches[0];
              previewPitches.push(...item.pitches);
            } else if (item.pitch) {
              item.pitch = shiftPitchByDiatonicSteps(item.pitch, diatonicDelta);
              previewPitches.push(item.pitch);
            }
          }
        });
      });

      pushScoreState(nextScore);

      if (previewPitches.length > 0) {
        handlePlayPreview(previewPitches.slice(0, 3), track.instrumentId);
      }
    },
    [handlePlayPreview, pushScoreState, score]
  );

  // Shift pitch of currently selected note/chord or transpose selected measure(s)
  const shiftSelectedPitch = useCallback(
    (diatonicDelta: number) => {
      if (!selection) return;

      if (selection.itemIndex === -1) {
        const selectedIndices = getSelectedMeasureIndices(selection);
        handleTransposeMeasure(selection.trackIndex, selectedIndices, diatonicDelta);
        return;
      }

      const { trackIndex, measureIndex, itemIndex } = selection;
      const nextScore: Score = JSON.parse(JSON.stringify(score));
      const item = nextScore.tracks[trackIndex]?.measures[measureIndex]?.items[itemIndex];
      if (!item || item.type !== 'note') return;

      const itemPitches =
        item.pitches && item.pitches.length > 0
          ? item.pitches
          : item.pitch
          ? [item.pitch]
          : [];

      if (itemPitches.length === 0) return;

      const shiftedPitches = itemPitches.map((p) =>
        shiftPitchByDiatonicSteps(p, diatonicDelta)
      );

      item.pitches = shiftedPitches;
      item.pitch = shiftedPitches[0];

      pushScoreState(nextScore);
      handlePlayPreview(shiftedPitches, nextScore.tracks[trackIndex].instrumentId);
    },
    [handlePlayPreview, handleTransposeMeasure, pushScoreState, score, selection]
  );

  // Delete selected note or clear / delete measure(s)
  const handleDeleteSelected = useCallback(() => {
    if (!selection) return;

    const nextScore: Score = JSON.parse(JSON.stringify(score));

    // If measure(s) selected
    if (selection.itemIndex === -1) {
      const selectedIndices = getSelectedMeasureIndices(selection);
      if (selectedIndices.length > 1) {
        // Multiple measures selected: delete measures across all tracks
        const sortedIndices = [...selectedIndices].sort((a, b) => b - a); // delete descending
        const totalMeasures = nextScore.tracks[0]?.measures.length || 0;

        // If all measures would be deleted, keep 1 empty measure
        if (sortedIndices.length >= totalMeasures) {
          nextScore.tracks.forEach((track) => {
            track.measures = [createEmptyMeasure(nextScore.timeSignature)];
          });
          pushScoreState(nextScore);
          setSelection({
            trackIndex: selection.trackIndex,
            measureIndex: 0,
            itemIndex: -1,
            selectedMeasureIndices: [0],
          });
          return;
        }

        nextScore.tracks.forEach((track) => {
          for (const idx of sortedIndices) {
            if (idx >= 0 && idx < track.measures.length) {
              track.measures.splice(idx, 1);
            }
          }
        });

        pushScoreState(nextScore);
        const newMax = (nextScore.tracks[0]?.measures.length || 1) - 1;
        const newMeasureIdx = Math.min(sortedIndices[sortedIndices.length - 1], newMax);
        setSelection({
          trackIndex: selection.trackIndex,
          measureIndex: newMeasureIdx,
          itemIndex: -1,
          selectedMeasureIndices: [newMeasureIdx],
        });
        return;
      }

      // Single measure selected -> reset measure to empty rest matching time signature
      const track = nextScore.tracks[selection.trackIndex];
      if (track) {
        track.measures[selection.measureIndex] = createEmptyMeasure(nextScore.timeSignature);
        pushScoreState(nextScore);
      }
      return;
    }

    // Individual note/rest selected
    let targetTrackIdx = selection.trackIndex;
    let targetMeasureIdx = selection.measureIndex;
    let targetItemIdx = selection.itemIndex;

    const track = nextScore.tracks[targetTrackIdx];
    const measure = track?.measures[targetMeasureIdx];
    const item = measure?.items[targetItemIdx];
    if (!item) return;

    if (item.type === 'note') {
      if (item.pitches && item.pitches.length > 1) {
        item.pitches.pop();
        item.pitch = item.pitches[0];
      } else {
        item.type = 'rest';
        item.pitch = undefined;
        item.pitches = undefined;
        item.isTied = false;
        delete item.isGliss;
        const capacity = getMeasureCapacity(nextScore.timeSignature);
        measure.items = cleanMeasureRests(measure.items, capacity);
      }
      pushScoreState(nextScore);
    }
  }, [pushScoreState, score, selection]);

  // Direct letter note entry (A-G)
  const handleDirectNoteEntry = useCallback(
    (letter: string) => {
      if (!selection || selection.itemIndex < 0) return;
      const upperLetter = letter.toUpperCase();
      if (!['C', 'D', 'E', 'F', 'G', 'A', 'B'].includes(upperLetter)) return;

      const track = score.tracks[selection.trackIndex];
      if (!track) return;

      const defaultOctave = track.clef === 'treble' ? 4 : 3;

      const pitch: Pitch = {
        step: upperLetter as any,
        octave: defaultOctave,
        accidental: activeAccidental,
      };

      handleNoteInsertOrUpdate(
        selection.trackIndex,
        selection.measureIndex,
        selection.itemIndex,
        pitch
      );
      handlePlayPreview(pitch, track.instrumentId);
    },
    [activeAccidental, handleNoteInsertOrUpdate, handlePlayPreview, score.tracks, selection]
  );

  // Virtual piano click handler
  const handlePianoKeyClick = useCallback(
    (pitch: Pitch) => {
      const p = { ...pitch };
      if (activeAccidental && !p.accidental) {
        p.accidental = activeAccidental;
      }
      if (selection && selection.itemIndex >= 0) {
        handleNoteInsertOrUpdate(
          selection.trackIndex,
          selection.measureIndex,
          selection.itemIndex,
          p
        );
      }
      handlePlayPreview(p);
    },
    [activeAccidental, handleNoteInsertOrUpdate, handlePlayPreview, selection]
  );

  // Transport Play / Stop
  const handleTogglePlay = useCallback(() => {
    if (isPlaying) {
      soundEngine.stopPlayback();
      setIsPlaying(false);
      setPlayheadPosition(null);
      setCountInStatus(null);
      setActivePlayingNoteIds(new Set());
    } else {
      setIsPlaying(true);
      setCountInStatus(countIn ? { isCountIn: true, beat: 1 } : null);
      soundEngine.setMetronome(metronome);
      const loopTarget = isLoopingMeasure ? (selection?.measureIndex ?? 0) : null;
      soundEngine.playScore(
        score,
        (mIdx, beatFraction, countInInfo) => {
          if (countInInfo?.isCountIn) {
            setCountInStatus(countInInfo);
          } else {
            setCountInStatus(null);
            setPlayheadPosition({ measureIndex: mIdx, beatFraction });
          }
        },
        (noteId) => {
          setActivePlayingNoteIds((prev) => new Set([...prev, noteId]));
          setTimeout(() => {
            setActivePlayingNoteIds((prev) => {
              const next = new Set(prev);
              next.delete(noteId);
              return next;
            });
          }, 200);
        },
        () => {
          setIsPlaying(false);
          setPlayheadPosition(null);
          setCountInStatus(null);
          setActivePlayingNoteIds(new Set());
        },
        loopTarget,
        countIn
      );
    }
  }, [isPlaying, isLoopingMeasure, metronome, countIn, score, selection?.measureIndex]);

  const handleRewind = useCallback(() => {
    if (isPlaying) {
      soundEngine.stopPlayback();
      setIsPlaying(false);
    }
    setPlayheadPosition(null);
    setCountInStatus(null);
    setActivePlayingNoteIds(new Set());
    setSelection({ trackIndex: 0, measureIndex: 0, itemIndex: 0 });
  }, [isPlaying]);

  // Global Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // When Mr. Arthur's avatar popup is enlarged:
      // Keyboard input has NO effect on composition at all, but ONLY listens for secret shortcuts:
      // - "adminbaby" -> Teacher / Classroom Admin mode
      // - "secret" -> Secret seasonal theme (Thanksgiving)
      if (isAvatarOpen) {
        e.preventDefault();
        e.stopPropagation();

        if (e.key === 'Escape') {
          setIsAvatarOpen(false);
          adminKeyBufferRef.current = '';
          secretKeyBufferRef.current = '';
          return;
        }

        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          const ch = e.key.toLowerCase();

          // 1. Check for "adminbaby"
          const adminCand = (adminKeyBufferRef.current + ch).slice(-9);
          if ('adminbaby'.startsWith(adminCand)) {
            adminKeyBufferRef.current = adminCand;
            if (adminCand === 'adminbaby') {
              adminKeyBufferRef.current = '';
              secretKeyBufferRef.current = '';
              setIsAvatarOpen(false);
              setOpenInTeacherMode(true);
              setIsClassroomModalOpen(true);
              return;
            }
          } else if (ch === 'a') {
            adminKeyBufferRef.current = 'a';
          } else {
            adminKeyBufferRef.current = '';
          }

          // 2. Check for "secret"
          const secretCand = (secretKeyBufferRef.current + ch).slice(-6);
          if ('secret'.startsWith(secretCand)) {
            secretKeyBufferRef.current = secretCand;
            if (secretCand === 'secret') {
              secretKeyBufferRef.current = '';
              adminKeyBufferRef.current = '';
              setIsAvatarOpen(false);
              setIsSecretTheme(true);
              soundEngine.playWelcomeChime();

              // Seasonal FX: a warm, cozy room sound on every instrument (a little more on the first track)
              setScore((prev) => {
                const updatedTracks = prev.tracks.map((track, idx) => {
                  const isDrums = track.instrumentId.startsWith('drum_');
                  const themeFx = isDrums
                    ? { ...THEME_TRACK_FX_DRUMS }
                    : idx === 0
                    ? { ...THEME_TRACK_FX_FIRST }
                    : { ...THEME_TRACK_FX_MELODIC };

                  return {
                    ...track,
                    fx: {
                      ...(track.fx || {}),
                      ...themeFx,
                    },
                  };
                });
                return { ...prev, tracks: updatedTracks };
              });
              return;
            }
          } else if (ch === 's') {
            secretKeyBufferRef.current = 's';
          } else {
            secretKeyBufferRef.current = '';
          }
        }
        return; // Completely suppress all composition keystrokes while avatar is enlarged!
      }

      if (e.key === 'Escape' && isFullScreen) {
        e.preventDefault();
        handleExitFullScreen();
        return;
      }

      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }

      if (currentApp !== 'staff-composer') {
        return;
      }

      // A pop-up window is open: the keys belong to it, not to the score behind it.
      if (isDialogOpen()) return;
      // Space / Enter on a focused button or link presses that control; it must not also play/edit the score.
      if (
        (e.code === 'Space' || e.key === ' ' || e.key === 'Enter') &&
        e.target instanceof Element &&
        e.target.closest('button, a[href], summary, [role="button"], [role="menuitem"], [role="tab"]')
      ) {
        return;
      }

      // Space -> Toggle Play / Pause (a held key must not flip play/pause back and forth)
      if (e.code === 'Space' || e.key === ' ' || e.key === 'Spacebar') {
        e.preventDefault();
        if (e.repeat) return;
        handleTogglePlay();
        return;
      }

      // ? -> keyboard shortcuts and student guide
      if ((e.key === '?' || (e.key === '/' && e.shiftKey)) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setIsHelpModalOpen(true);
        return;
      }

      // Copy Measure (Ctrl+C / Cmd+C)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && selection?.itemIndex === -1) {
        e.preventDefault();
        handleCopyMeasure();
        return;
      }

      // Paste Measure (Ctrl+V / Cmd+V)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && selection?.itemIndex === -1) {
        e.preventDefault();
        handlePasteMeasure();
        return;
      }

      // Undo / Redo
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }

      // Durations: 1 to 5
      if (['1', '2', '3', '4', '5'].includes(e.key)) {
        e.preventDefault();
        const map: Record<string, NoteDuration> = {
          '1': 1,
          '2': 0.5,
          '3': 0.25,
          '4': 0.125,
          '5': 0.0625,
        };
        setActiveDuration(map[e.key]);
        setIsRestMode(false);
        setIsSelectMode(false);
        return;
      }

      // Modifiers
      if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        setIsRestMode((v) => !v);
        setIsSelectMode(false);
        return;
      }
      if (e.key === '.') {
        e.preventDefault();
        handleToggleDotted();
        return;
      }
      if (e.key.toLowerCase() === 't') {
        e.preventDefault();
        handleToggleTied();
        return;
      }

      // Delete / Backspace
      if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault();
        handleDeleteSelected();
        return;
      }

      // Arrow navigation & pitch shift
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        shiftSelectedPitch(1);
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        shiftSelectedPitch(-1);
        return;
      }
      if (e.key === 'ArrowLeft' && selection) {
        e.preventDefault();
        if (selection.itemIndex > 0) {
          setSelection({ ...selection, itemIndex: selection.itemIndex - 1 });
        } else if (selection.measureIndex > 0) {
          const prevM = selection.measureIndex - 1;
          const items = score.tracks[selection.trackIndex]?.measures[prevM]?.items || [];
          setSelection({
            ...selection,
            measureIndex: prevM,
            itemIndex: Math.max(0, items.length - 1),
          });
        }
        return;
      }
      if (e.key === 'ArrowRight' && selection) {
        e.preventDefault();
        const currentItems = score.tracks[selection.trackIndex]?.measures[selection.measureIndex]?.items || [];
        if (selection.itemIndex >= 0 && selection.itemIndex < currentItems.length - 1) {
          setSelection({ ...selection, itemIndex: selection.itemIndex + 1 });
        } else {
          const totalMeasures = score.tracks[selection.trackIndex]?.measures.length || 0;
          if (selection.measureIndex < totalMeasures - 1) {
            setSelection({
              ...selection,
              measureIndex: selection.measureIndex + 1,
              itemIndex: 0,
            });
          }
        }
        return;
      }

      // Direct letter entry A-G
      if (/^[a-gA-G]$/.test(e.key)) {
        e.preventDefault();
        handleDirectNoteEntry(e.key);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    handleCopyMeasure,
    handleDeleteSelected,
    handleDirectNoteEntry,
    handleExitFullScreen,
    handlePasteMeasure,
    handleRedo,
    handleToggleDotted,
    handleTogglePlay,
    handleToggleTied,
    handleUndo,
    isAvatarOpen,
    isFullScreen,
    currentApp,
    score.tracks,
    selection,
    shiftSelectedPitch,
  ]);

  // Add new measure across all tracks
  const handleAddMeasure = useCallback(() => {
    const nextScore: Score = JSON.parse(JSON.stringify(score));
    nextScore.tracks.forEach((track) => {
      track.measures.push(createEmptyMeasure(nextScore.timeSignature));
    });
    pushScoreState(nextScore);
  }, [pushScoreState, score]);

  const latestScoreRef = useRef(score);
  latestScoreRef.current = score;

  // Web MIDI Controller Keyboard Note Entry for Staff Composer
  const midiChordBufferRef = useRef<{
    pitches: Pitch[];
    timer: number | null;
  }>({ pitches: [], timer: null });

  useEffect(() => {
    // No permission prompt on page load: only reconnect if the browser already remembers an earlier
    // "allow". Otherwise the student taps the MIDI button in the top bar (onInitMidi).
    webMidiService.initIfAlreadyAllowed().catch(() => {});
    const unsubDevices = webMidiService.onDevicesChanged((devices) => {
      setMidiDevices([...devices]);
    });

    const unsubNoteOn = webMidiService.onNoteOn((midiNumber, velocity, pitch, drumSound) => {
      if (currentApp !== 'staff-composer') return;

      const trackIdx = selection ? selection.trackIndex : 0;
      const currentTrack = score.tracks[trackIdx] || score.tracks[0];
      if (!currentTrack) return;
      const isDrumTrack = currentTrack.instrumentId.startsWith('drum_');

      // 1. Audio Audition
      if (isDrumTrack) {
        const soundToPlay = drumSound || getDrumSoundForPitch(pitch);
        soundEngine.playDrumHit(
          soundToPlay,
          undefined,
          Math.max(0.7, velocity),
          undefined,
          undefined,
          currentTrack.instrumentId as DrumKitType
        );
      } else {
        soundEngine.playNotePreview(pitch, currentTrack.instrumentId, 0.65, score.keySignature);
      }

      // If the score is playing, allow jamming/auditioning live along with playback without modifying notes
      if (isPlaying) {
        return;
      }

      // 2. Step-Time Score Entry (with 35ms buffer to capture chords cleanly)
      const pitchToInsert = isDrumTrack && drumSound ? getDrumPitchForSound(drumSound) : pitch;
      midiChordBufferRef.current.pitches.push(pitchToInsert);

      if (midiChordBufferRef.current.timer !== null) {
        window.clearTimeout(midiChordBufferRef.current.timer);
      }

      midiChordBufferRef.current.timer = window.setTimeout(() => {
        const chordPitches = [...midiChordBufferRef.current.pitches];
        midiChordBufferRef.current = { pitches: [], timer: null };

        if (chordPitches.length === 0) return;

        // Deduplicate identical pitches in chord
        const uniquePitches = chordPitches.filter(
          (p, i, arr) => arr.findIndex((x) => x.step === p.step && x.octave === p.octave) === i
        );

        // Build the whole next score here (note plus, if the measure is now full and was the last
        // one, a new measure) and push it once. Doing this inside a state updater ran it twice in
        // some cases and let the add-measure step overwrite the note that had just been entered.
        const nextScore: Score = JSON.parse(JSON.stringify(latestScoreRef.current));
        const tIdx = selection ? selection.trackIndex : 0;
        const mIdx = selection ? selection.measureIndex : 0;
        const iIdx = selection ? Math.max(0, selection.itemIndex) : 0;

        const track = nextScore.tracks[tIdx];
        if (!track) return;
        const measure = track.measures[mIdx];
        if (!measure) return;

        const capacity = getMeasureCapacity(nextScore.timeSignature);
        let priorBeat = 0;
        for (let i = 0; i < iIdx && i < measure.items.length; i++) {
          priorBeat += getItemDuration(measure.items[i]);
        }

        const newItem: NoteItem = {
          id: 'n_' + Math.random().toString(36).substring(2, 9),
          type: 'note',
          pitch: uniquePitches[0],
          pitches: uniquePitches.length > 1 ? uniquePitches : [uniquePitches[0]],
          duration: activeDuration,
          isDotted,
          isTied,
          isTriplet,
          articulation: activeArticulation,
          dynamic: activeDynamic,
        };

        measure.items = insertNoteAtBeat(measure.items, newItem, priorBeat, capacity);

        // Next cursor position for step-time entry
        const newlyAddedIdx = measure.items.findIndex((it) => it.id === newItem.id);
        const nextItemIdx = newlyAddedIdx + 1;
        let nextSelection = { trackIndex: tIdx, measureIndex: mIdx, itemIndex: nextItemIdx };
        if (nextItemIdx >= measure.items.length) {
          // Measure filled: advance to the next measure, creating it across all tracks if needed
          const nextMIdx = mIdx + 1;
          if (nextMIdx >= track.measures.length) {
            nextScore.tracks.forEach((t) => {
              t.measures.push(createEmptyMeasure(nextScore.timeSignature));
            });
          }
          nextSelection = { trackIndex: tIdx, measureIndex: nextMIdx, itemIndex: 0 };
        }

        pushScoreState(nextScore);
        setSelection(nextSelection);
        if (isBigStaff) setBigStaffMeasureIndex(nextSelection.measureIndex);
      }, 35);
    });

    return () => {
      unsubDevices();
      unsubNoteOn();
      if (midiChordBufferRef.current.timer !== null) {
        window.clearTimeout(midiChordBufferRef.current.timer);
      }
    };
  }, [
    activeArticulation,
    activeDuration,
    activeDynamic,
    currentApp,
    isBigStaff,
    isDotted,
    isPlaying,
    isTied,
    isTriplet,
    pushScoreState,
    score,
    selection,
  ]);

  // Update track properties
  const handleUpdateTrack = useCallback(
    (trackIndex: number, updates: Partial<Track>) => {
      if (updates.name !== undefined && containsProfanity(updates.name)) {
        triggerProfanityAlert('instrument / track names');
        return;
      }
      const nextScore: Score = JSON.parse(JSON.stringify(score));
      Object.assign(nextScore.tracks[trackIndex], updates);
      pushScoreState(nextScore);
    },
    [pushScoreState, score, triggerProfanityAlert]
  );

  // Remove track
  const handleRemoveTrack = useCallback(
    (trackIndex: number) => {
      if (score.tracks.length <= 1) return;
      const nextScore: Score = JSON.parse(JSON.stringify(score));
      nextScore.tracks.splice(trackIndex, 1);
      pushScoreState(nextScore);
      setSelection({ trackIndex: 0, measureIndex: 0, itemIndex: 0 });
    },
    [pushScoreState, score]
  );

  // Add instrument track
  const handleAddInstrument = useCallback(
    (inst: InstrumentDefinition) => {
      const nextScore: Score = JSON.parse(JSON.stringify(score));
      const measureCount = Math.max(...nextScore.tracks.map((t) => t.measures.length), 4);
      const newMeasures = Array.from({ length: measureCount }).map(() =>
        createEmptyMeasure(nextScore.timeSignature)
      );

      const newTrack: Track = {
        id: 'track_' + Math.random().toString(36).substring(2, 9),
        name: inst.name,
        instrumentId: inst.id,
        clef: inst.clef,
        volume: 0.8,
        muted: false,
        soloed: false,
        measures: newMeasures,
        ...(isSecretTheme
          ? {
              fx: {
                ...(nextScore.tracks.length === 0 ? THEME_TRACK_FX_FIRST : THEME_TRACK_FX_MELODIC),
              },
            }
          : {}),
      };

      nextScore.tracks.push(newTrack);
      pushScoreState(nextScore);
    },
    [pushScoreState, score, isSecretTheme]
  );

  // Add Grand Staff
  const handleAddGrandPiano = useCallback(() => {
    const nextScore: Score = JSON.parse(JSON.stringify(score));
    const measureCount = Math.max(...nextScore.tracks.map((t) => t.measures.length), 4);

    const rhTrack: Track = {
      id: 'track_rh_' + Math.random().toString(36).substring(2, 9),
      name: 'Piano (Right Hand)',
      instrumentId: 'piano_treble',
      clef: 'treble',
      volume: 0.8,
      muted: false,
      soloed: false,
      measures: Array.from({ length: measureCount }).map(() =>
        createEmptyMeasure(nextScore.timeSignature)
      ),
      ...(isSecretTheme
        ? {
            fx: { ...THEME_TRACK_FX_FIRST },
          }
        : {}),
    };

    const lhTrack: Track = {
      id: 'track_lh_' + Math.random().toString(36).substring(2, 9),
      name: 'Piano (Left Hand)',
      instrumentId: 'piano_bass',
      clef: 'bass',
      volume: 0.8,
      muted: false,
      soloed: false,
      measures: Array.from({ length: measureCount }).map(() =>
        createEmptyMeasure(nextScore.timeSignature)
      ),
      ...(isSecretTheme
        ? {
            fx: { ...THEME_TRACK_FX_MELODIC },
          }
        : {}),
    };

    nextScore.tracks.push(rhTrack, lhTrack);
    pushScoreState(nextScore);
  }, [pushScoreState, score, isSecretTheme]);

  // Reset to single blank treble staff
  const handleNewBlankScore = useCallback(() => {
    const blank = JSON.parse(JSON.stringify(DEFAULT_BLANK_SCORE));
    if (studentSession) {
      blank.composer = studentSession.firstName;
    }
    if (isSecretTheme && blank.tracks && blank.tracks[0]) {
      blank.tracks[0].fx = { ...THEME_TRACK_FX_FIRST };
    }
    setCurrentProjectId(null);
    setEditingAsTeacher(null);
    setScore(blank);
    setHistory([JSON.parse(JSON.stringify(blank))]);
    setHistoryIndex(0);
    setSelection({ trackIndex: 0, measureIndex: 0, itemIndex: 0 });
  }, [studentSession, isSecretTheme]);

  // Add Drum Track with selected beat
  const handleAddDrumTrack = useCallback(
    (groove: DrumGroove) => {
      const nextScore: Score = JSON.parse(JSON.stringify(score));
      const measureCount = Math.max(...nextScore.tracks.map((t) => t.measures.length), 4);

      // Tile groove measures across the whole score
      const newMeasures = Array.from({ length: measureCount }).map((_, mIdx) => {
        const patternMeasure = groove.measures[mIdx % groove.measures.length];
        return {
          id: 'm_dr_' + Math.random().toString(36).substring(2, 9),
          items: patternMeasure.items.map((it) => ({
            ...it,
            id: 'n_dr_' + Math.random().toString(36).substring(2, 9),
          })),
        };
      });

      const newTrack: Track = {
        id: 'track_drum_' + Math.random().toString(36).substring(2, 9),
        name: `Drums (${groove.name})`,
        instrumentId: groove.kitType || 'drum_kit',
        clef: 'treble',
        volume: 0.85,
        muted: false,
        soloed: false,
        measures: newMeasures,
        ...(isSecretTheme
          ? {
              fx: { ...THEME_TRACK_FX_DRUMS },
            }
          : {}),
      };

      nextScore.tracks.push(newTrack);
      // Auto-adapt tempo if this is added to a blank single staff
      if (
        nextScore.tracks.length === 2 &&
        nextScore.tracks[0].measures.every((m) => m.items.every((it) => it.type === 'rest'))
      ) {
        nextScore.tempo = groove.tempo;
      }
      pushScoreState(nextScore);
      setSelection({
        trackIndex: nextScore.tracks.length - 1,
        measureIndex: 0,
        itemIndex: 0,
      });
    },
    [pushScoreState, score, isSecretTheme]
  );

  // Apply Drum Beat to currently selected track
  const handleApplyGrooveToSelectedTrack = useCallback(
    (groove: DrumGroove) => {
      if (!selection) return;
      const nextScore: Score = JSON.parse(JSON.stringify(score));
      const targetTrack = nextScore.tracks[selection.trackIndex];
      if (!targetTrack) return;

      targetTrack.name = `Drums (${groove.name})`;
      targetTrack.instrumentId = groove.kitType || 'drum_kit';
      targetTrack.clef = 'treble';
      if (isSecretTheme) {
        targetTrack.fx = {
          ...(targetTrack.fx || {}),
          ...THEME_TRACK_FX_DRUMS,
        };
      }

      targetTrack.measures = targetTrack.measures.map((m, mIdx) => {
        const patternMeasure = groove.measures[mIdx % groove.measures.length];
        return {
          id: m.id,
          items: patternMeasure.items.map((it) => ({
            ...it,
            id: 'n_dr_' + Math.random().toString(36).substring(2, 9),
          })),
        };
      });

      pushScoreState(nextScore);
    },
    [pushScoreState, score, selection, isSecretTheme]
  );

  // Export JSON file
  const handleExportJSON = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(score, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `${score.title.replace(/\s+/g, '_')}_score.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  // Import JSON file
  const handleImportJSON = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const loadedScore = JSON.parse(event.target?.result as string);
        if (!isScoreShape(loadedScore)) {
          void alertDialog('That file is not a Staff Composer song. Please choose a song file saved from this site.');
        } else {
          const cleanScore = sanitizeLoadedScore(loadedScore);
          setCurrentProjectId(null);
          setEditingAsTeacher(null);
          setScore(cleanScore);
          setHistory([JSON.parse(JSON.stringify(cleanScore))]);
          setHistoryIndex(0);
          setSelection({ trackIndex: 0, measureIndex: 0, itemIndex: 0 });
        }
      } catch {
        void alertDialog('Invalid score file format. Please upload a valid Staff Composer JSON score.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const selectedMeasure =
    score.tracks[selection?.trackIndex ?? 0]?.measures[selection?.measureIndex ?? 0];
  const hasRepeatStart = Boolean(selectedMeasure?.repeatStart);
  const hasRepeatEnd = Boolean(selectedMeasure?.repeatEnd);
  const currentMeasureEnding: VoltaEnding = selectedMeasure?.ending || null;
  const selectedNoteLyric =
    selection && selection.itemIndex >= 0
      ? selectedMeasure?.items[selection.itemIndex]?.lyric || ''
      : '';
  const selectedGlissItem =
    selection && selection.itemIndex >= 0 ? selectedMeasure?.items[selection.itemIndex] : undefined;
  const canToggleGliss = selectedGlissItem?.type === 'note';
  const isSelectedGliss = Boolean(canToggleGliss && selectedGlissItem?.isGliss);

  if (isPrintView) {
    return (
      <React.Suspense fallback={<ToolLoading />}>
        <PrintView
          score={score}
          onExit={() => setIsPrintView(false)}
          uiMode={uiMode}
          showPitchNames={showPitchNames}
          noteLabelMode={noteLabelMode}
          boomwhackerColors={boomwhackerColors}
          showBeatCounters={showBeatCounters}
          countingMode={countingMode}
        />
      </React.Suspense>
    );
  }

  const renderSharedAuthAndModals = () => (
    <>
      {shareStatus && (
        <div
          role={shareStatus === 'missing' ? 'alertdialog' : 'status'}
          aria-live="polite"
          className="fixed inset-0 z-[300] flex items-center justify-center p-4 bg-[#0B0F19] text-slate-100 font-['Fredoka',sans-serif]"
        >
          {shareStatus === 'loading' ? (
            <div className="flex items-center gap-3 text-lg">
              <span className="h-5 w-5 rounded-full border-2 border-slate-500 border-t-amber-400 animate-spin" />
              Loading shared song…
            </div>
          ) : (
            <div className="max-w-md w-full rounded-3xl border-2 border-amber-400/60 bg-slate-900 p-6 text-center shadow-2xl">
              <div className="text-4xl mb-2" aria-hidden="true">🔗</div>
              <h2 className="text-xl font-black text-white">We could not open that shared link</h2>
              <p className="mt-2 text-sm text-slate-300">
                The link may have been copied wrong, or it may have been removed, or the internet may be down. Ask for the link again, or try once more.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="rounded-xl bg-slate-800 border border-slate-600 px-4 py-2 text-sm font-bold text-slate-100 hover:bg-slate-700 cursor-pointer"
                >
                  Try again
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShareStatus(null);
                    try {
                      window.history.replaceState(null, '', window.location.pathname);
                    } catch {
                      // ignore
                    }
                  }}
                  className="rounded-xl bg-amber-400 px-4 py-2 text-sm font-black text-slate-900 hover:bg-amber-300 cursor-pointer"
                >
                  Continue without it
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      <HelpModal isOpen={isHelpModalOpen} onClose={() => setIsHelpModalOpen(false)} />
      <EdLawPrivacyModal isOpen={isEdLawModalOpen} onClose={() => setIsEdLawModalOpen(false)} />

      {isAvatarOpen && (
        <div
          onClick={() => {
            setIsAvatarOpen(false);
            adminKeyBufferRef.current = '';
            secretKeyBufferRef.current = '';
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs animate-in fade-in duration-150 cursor-pointer"
        >
          <DialogBehavior
            label="Mr. Arthur"
            onClose={() => {
              setIsAvatarOpen(false);
              adminKeyBufferRef.current = '';
              secretKeyBufferRef.current = '';
            }}
          />
          <div
            className="relative bg-slate-900 border-2 border-amber-400/60 rounded-3xl p-4 sm:p-5 shadow-2xl max-w-sm w-full flex flex-col items-center gap-3 animate-in zoom-in-95 duration-150 cursor-pointer select-none"
          >
            <div className="w-64 h-64 sm:w-72 sm:h-72 rounded-2xl overflow-hidden bg-black border border-slate-700 shadow-xl ring-2 ring-amber-400/30">
              <MrArthurAvatarImg
                size={512}
                alt="Mr. Arthur"
                className="w-full h-full object-contain cursor-pointer"
              />
            </div>

            <div className="text-center">
              <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300 font-['Fredoka',sans-serif]">
                Welcome to
              </div>
              <div className="text-xl font-black bg-gradient-to-r from-amber-300 via-rose-300 to-sky-300 bg-clip-text text-transparent font-['Fredoka',sans-serif]">
                Mr. Arthur&apos;s Music Lab
              </div>
              <p className="text-xs text-slate-400 mt-1">Click image or anywhere to close</p>
            </div>
          </div>
        </div>
      )}

      <ClassroomModal
        isOpen={isClassroomModalOpen}
        onClose={() => {
          setIsClassroomModalOpen(false);
          setOpenInTeacherMode(false);
        }}
        openInTeacherMode={openInTeacherMode}
        studentSession={studentSession}
        onStudentLoginSuccess={(session, projects) => {
          setStudentSession(session);
          saveStudentSession(session);
          setEditingAsTeacher(null);
          if (
            !score.composer.trim() ||
            score.composer.trim().toLowerCase() === 'student composer'
          ) {
            setScore((prev) => ({ ...prev, composer: session.firstName }));
          }
          if (projects.length === 0) {
            setIsClassroomModalOpen(false);
          }
        }}
        onStudentLogout={() => {
          setStudentSession(null);
          saveStudentSession(null);
          setCurrentProjectId(null);
          setBeatProjectId(null);
          setDawProjectId(null);
          setEditingAsTeacher(null);
          setCloudSaveStatus('idle');
        }}
        onStudentUpdateSession={(updatedSession) => {
          setStudentSession(updatedSession);
        }}
        currentScore={score}
        currentProjectId={
          currentApp === 'beat-machine' ? beatProjectId : currentApp === 'daw' ? dawProjectId : currentProjectId
        }
        onLoadProject={(proj, asTeacher) => {
          if (asTeacher) {
            setEditingAsTeacher(asTeacher);
          } else {
            setEditingAsTeacher(null);
          }

          // If the song belongs to Beat Machine, load song and switch directly to Beat Machine!
          if (proj.appType === 'beat-machine') {
            setBeatProjectId(proj.id);
            if (proj.projectData) {
              setBeatMachineLoadedSong(proj.projectData);
            }
            handleSelectApp('beat-machine');
            return;
          }

          // If the song belongs to Rhythm Rock Stars, switch to Rhythm Rock Stars!
          if (proj.appType === 'rhythm-rockstars') {
            handleSelectApp('rhythm-rockstars');
            return;
          }

          // If the song belongs to Studio DAW, load project and switch directly to DAW!
          if (proj.appType === 'daw') {
            setDawProjectId(proj.id);
            if (proj.projectData) {
              setDawLoadedProject(proj.projectData);
            }
            handleSelectApp('daw');
            return;
          }

          // Default: Staff Composer
          setCurrentProjectId(proj.id);
          const clean = sanitizeLoadedScore(proj.score || DEFAULT_BLANK_SCORE);
          clean.title = proj.title;
          setScore(clean);
          setHistory([JSON.parse(JSON.stringify(clean))]);
          setHistoryIndex(0);
          setSelection({ trackIndex: 0, measureIndex: 0, itemIndex: 0 });
          handleSelectApp('staff-composer');
        }}
        onStartNewSong={() => {
          handleNewBlankScore();
          handleSelectApp('staff-composer');
        }}
        onManualSaveCurrentSong={async (customTitle, teacherOverride) => {
          const nextTitle = (customTitle || score.title || '').trim();
          if (teacherOverride || editingAsTeacher) {
            const target = teacherOverride || editingAsTeacher!;
            const nextScore: Score = {
              ...score,
              title: nextTitle,
              composer: teacherOverride ? teacherOverride.teacherName : score.composer,
            };
            setScore(nextScore);
            const studentId = 'teacherId' in target ? target.teacherId : target.studentId;
            const res = await saveStudentProject({
              studentId,
              isTeacher: true,
              teacherPin: target.teacherPin,
              projectId: currentProjectId,
              title: nextTitle,
              score: nextScore,
              appType: 'staff-composer',
            });
            if (res.saved && res.project) {
              setCurrentProjectId(res.project.id);
              setCloudSaveStatus('saved');
            }
            return;
          }

          if (!studentSession) return;
          const nextScore: Score = {
            ...score,
            title: nextTitle,
            composer:
              !score.composer.trim() ||
              score.composer.trim().toLowerCase() === 'student composer'
                ? studentSession.firstName
                : score.composer,
          };
          setScore(nextScore);
          const res = await saveStudentProject({
            studentId: studentSession.id,
            pin: studentSession.pin,
            projectId: currentProjectId,
            title: nextTitle,
            score: nextScore,
            appType: 'staff-composer',
          });
          if (res.saved && res.project) {
            setCurrentProjectId(res.project.id);
            setCloudSaveStatus('saved');
          }
        }}
        editingAsTeacher={editingAsTeacher}
        onExitTeacherEditMode={() => {
          setEditingAsTeacher(null);
          setCurrentProjectId(null);
          setCloudSaveStatus('idle');
        }}
      />

      <LazyClassroomToolBoxModal
        isOpen={isToolBoxModalOpen}
        onClose={() => setIsToolBoxModalOpen(false)}
        initialTool={toolBoxInitialTool}
      />
    </>
  );

  if (currentApp === 'hub') {
    return (
      <>
        <MusicLabLanding
          onSelectApp={handleSelectApp}
          openTool={landingTool}
          onOpenTool={handleLandingTool}
          onSwitchTool={handleLandingToolSwitch}
          studentSession={studentSession}
          onOpenClassroom={() => {
            setOpenInTeacherMode(false);
            setIsClassroomModalOpen(true);
          }}
          onOpenEdLaw={() => setIsEdLawModalOpen(true)}
          onOpenAvatar={() => {
            soundEngine.playWelcomeChime();
            setIsAvatarOpen(true);
          }}
        />
        {renderSharedAuthAndModals()}
      </>
    );
  }

  if (currentApp === 'rhythm-rockstars') {
    return (
      <>
        <ErrorBoundary toolName="Rhythm Rock Stars" onBackToHub={handleBackToHub}>
        <React.Suspense fallback={<ToolLoading />}>
          <RhythmRockStarsApp
            onBackToHub={handleBackToHub}
            studentSession={studentSession}
            onOpenClassroomModal={() => {
              setOpenInTeacherMode(false);
              setIsClassroomModalOpen(true);
            }}
            onOpenAvatar={() => {
              soundEngine.playWelcomeChime();
              setIsAvatarOpen(true);
            }}
          />
        </React.Suspense>
        </ErrorBoundary>
        {renderSharedAuthAndModals()}
      </>
    );
  }

  if (currentApp === 'beat-machine') {
    return (
      <>
        <ErrorBoundary toolName="Beat Machine" onBackToHub={handleBackToHub}>
        <React.Suspense fallback={<ToolLoading />}>
          <BeatMachineApp
            onBackToHub={handleBackToHub}
            studentSession={studentSession}
            loadedSongData={beatMachineLoadedSong}
            onClearLoadedSongData={() => setBeatMachineLoadedSong(null)}
            currentProjectId={beatProjectId}
            onProjectSaved={(newId) => setBeatProjectId(newId)}
            onOpenClassroomModal={() => {
              setOpenInTeacherMode(false);
              setIsClassroomModalOpen(true);
            }}
            onOpenAvatar={() => {
              soundEngine.playWelcomeChime();
              setIsAvatarOpen(true);
            }}
          />
        </React.Suspense>
        </ErrorBoundary>
        {renderSharedAuthAndModals()}
      </>
    );
  }

  if (currentApp === 'daw') {
    return (
      <>
        <ErrorBoundary toolName="Studio DAW" onBackToHub={handleBackToHub}>
        <React.Suspense fallback={<ToolLoading />}>
          <DawApp
            onBackToHub={handleBackToHub}
            studentSession={studentSession}
            loadedProjectData={dawLoadedProject}
            onClearLoadedProjectData={() => setDawLoadedProject(null)}
            currentProjectId={dawProjectId}
            onProjectSaved={(newId) => setDawProjectId(newId)}
            onOpenClassroomModal={() => {
              setOpenInTeacherMode(false);
              setIsClassroomModalOpen(true);
            }}
            onOpenAvatar={() => {
              soundEngine.playWelcomeChime();
              setIsAvatarOpen(true);
            }}
          />
        </React.Suspense>
        </ErrorBoundary>
        {renderSharedAuthAndModals()}
      </>
    );
  }

  if (currentApp === 'staff-wars') {
    return (
      <>
        <ErrorBoundary toolName="Staff Wars" onBackToHub={handleBackToHub}>
        <React.Suspense fallback={<ToolLoading />}>
          <StaffWarsApp
            onBackToHub={handleBackToHub}
            studentSession={studentSession}
            onOpenAvatar={() => {
              soundEngine.playWelcomeChime();
              setIsAvatarOpen(true);
            }}
          />
        </React.Suspense>
        </ErrorBoundary>
        {renderSharedAuthAndModals()}
      </>
    );
  }

  return (
    <React.Suspense fallback={<ToolLoading />}>
    <div
      className={`${
        isFullScreen ? 'fixed inset-0 z-50' : 'min-h-screen'
      } bg-[#0B0F19] flex flex-col font-sans select-none text-slate-100 ${
        isSecretTheme ? 'thanksgiving-theme' : ''
      }`}
    >
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept=".json"
        className="hidden"
      />

      {soundNotice && (
        <div role="status" className="w-full bg-amber-500 text-slate-900 px-4 py-2 text-xs font-bold flex items-center justify-center gap-2 shadow-lg z-50">
          <span>🔇</span>
          <span>Some instrument sounds could not load (the school network may block them), so a simpler built-in sound is playing.</span>
          <button
            onClick={() => setSoundNotice(false)}
            className="ml-3 px-2 py-0.5 rounded bg-amber-700/80 hover:bg-amber-700 text-white text-[12px] cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Strict Classroom Profanity Filter Alert Banner */}
      {profanityAlert && (
        <div className="w-full bg-rose-600 text-white px-4 py-2 text-xs font-bold flex items-center justify-center gap-2 shadow-lg z-50">
          <span>⚠️</span>
          <span>{profanityAlert}</span>
          <button
            onClick={() => setProfanityAlert(null)}
            className="ml-3 px-2 py-0.5 rounded bg-rose-800/80 hover:bg-rose-800 text-[12px] cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {!isFullScreen && (
        <TransportBar
          onBackToHub={handleBackToHub}
          title={score.title}
          composer={score.composer}
          onChangeTitle={(t) => {
            if (containsProfanity(t)) {
              triggerProfanityAlert('the song title');
              return;
            }
            const next = { ...score, title: t };
            setScore(next);
          }}
          onChangeComposer={(c) => {
            if (containsProfanity(c)) {
              triggerProfanityAlert('the composer name');
              return;
            }
            const next = { ...score, composer: c };
            setScore(next);
          }}
          isPlaying={isPlaying}
          onTogglePlay={handleTogglePlay}
          onRewind={handleRewind}
          isLoopingMeasure={isLoopingMeasure}
          onToggleLoopMeasure={() => setIsLoopingMeasure((v) => !v)}
          selectedMeasureNumber={(selection?.measureIndex ?? 0) + 1}
          tempo={score.tempo}
          onChangeTempo={(bpm) => {
            const next = { ...score, tempo: bpm };
            setScore(next);
          }}
          metronome={metronome}
          onToggleMetronome={() => setMetronome((v) => !v)}
          countIn={countIn}
          onToggleCountIn={() => {
            const next = !countIn;
            setCountIn(next);
            try {
              localStorage.setItem('staff_composer_count_in', String(next));
            } catch {}
          }}
          countInStatus={countInStatus}
          onOpenTranspose={() => setIsTransposeModalOpen(true)}
          timeSignature={score.timeSignature}
          onChangeTimeSignature={(ts) => {
            const nextScore: Score = JSON.parse(JSON.stringify(score));
            nextScore.timeSignature = ts;
            const newCapacity = getMeasureCapacity(ts);
            nextScore.tracks.forEach((t) => {
              t.measures.forEach((m) => {
                m.items = cleanMeasureRests(m.items, newCapacity);
              });
            });
            pushScoreState(nextScore);
          }}
          keySignature={score.keySignature}
          onChangeKeySignature={(ks) => {
            const next = { ...score, keySignature: ks };
            pushScoreState(next);
          }}
          onAddMeasure={handleAddMeasure}
          onOpenTemplates={() => setIsTemplatesModalOpen(true)}
          onOpenEnsembleTemplates={() => setIsEnsembleTemplatesModalOpen(true)}
          onOpenToolBox={() => {
            setToolBoxInitialTool('tempo-tapper');
            setIsToolBoxModalOpen(true);
          }}
          onPrint={() => setIsPrintView(true)}
          onOpenInstrumentManager={() => setIsInstrumentModalOpen(true)}
          onOpenDrumBeats={() => setIsDrumBeatsModalOpen(true)}
          onNewBlankScore={handleNewBlankScore}
          trackCount={score.tracks.length}
          onToggleMixer={() => setIsMixerOpen(true)}
          onShare={handleShare}
          viewLayout={viewLayout}
          onChangeViewLayout={setViewLayout}
          onEnterFullScreen={handleEnterFullScreen}
          noteLabelMode={noteLabelMode}
          onChangeNoteLabelMode={setNoteLabelMode}
          boomwhackerColors={boomwhackerColors}
          onToggleBoomwhackerColors={() => setBoomwhackerColors((v) => !v)}
          countingMode={countingMode}
          onChangeCountingMode={setCountingMode}
          showBeatCounters={showBeatCounters}
          onToggleBeatCounters={() =>
            setCountingMode((prev) => (prev === 'off' ? 'numbers' : 'off'))
          }
          lastSavedTime={lastSavedTime}
          studentFirstName={studentSession?.firstName || null}
          editingAsTeacherStudentName={editingAsTeacher?.studentName || null}
          cloudSaveStatus={cloudSaveStatus}
          onOpenClassroomModal={() => {
            setOpenInTeacherMode(false);
            setIsClassroomModalOpen(true);
          }}
          isAvatarOpen={isAvatarOpen}
          onOpenAvatar={() => setIsAvatarOpen(true)}
          onCloseAvatar={() => {
            setIsAvatarOpen(false);
            adminKeyBufferRef.current = '';
            secretKeyBufferRef.current = '';
          }}
          onExportPdf={() => void import('./utils/pdfExport').then((m) => m.exportScoreToPdf(score))}
          onExportWav={() => soundEngine.exportWav(score)}
          onExportMidi={() => void import('./utils/scoreExport').then((m) => m.exportScoreToMidi(score))}
          onExportMusicXml={() => void import('./utils/scoreExport').then((m) => m.exportScoreToMusicXml(score))}
          onExportJson={handleExportJSON}
          onImportJson={handleImportJSON}
          onOpenHelp={() => setIsHelpModalOpen(true)}
          midiDevices={midiDevices}
          onInitMidi={() => webMidiService.init()}
          isSecretTheme={isSecretTheme}
        />
      )}

      <main
        id="staff-composer-main-scroll"
        className={`flex-1 overflow-auto bg-gradient-to-b from-[#0B0F19] via-[#0D1527] to-[#070A12] flex flex-col items-center ${
          isFullScreen ? 'p-2 sm:p-4 pb-20' : 'p-4 sm:p-6 pb-32'
        } relative`}
      >
        <div className="w-full max-w-full flex flex-col items-center gap-3">
          {isFullScreen ? (
            <FullScreenMiniPalette
              title={score.title}
              isPlaying={isPlaying}
              onTogglePlay={handleTogglePlay}
              onRewind={handleRewind}
              isSelectMode={isSelectMode}
              onToggleSelectMode={() => setIsSelectMode((v) => !v)}
              activeDuration={activeDuration}
              onChangeDuration={handleChangeDuration}
              isRestMode={isRestMode}
              onToggleRestMode={() => setIsRestMode((v) => !v)}
              isDotted={isDotted}
              onToggleDotted={handleToggleDotted}
              activeAccidental={activeAccidental}
              onChangeAccidental={handleChangeAccidental}
              onDeleteSelected={handleDeleteSelected}
              canUndo={historyIndex > 0}
              canRedo={historyIndex < history.length - 1}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onAddMeasure={handleAddMeasure}
              viewLayout={viewLayout}
              onChangeViewLayout={setViewLayout}
              scoreZoom={fullScreenZoom}
              onChangeScoreZoom={setFullScreenZoom}
              onExitFullScreen={handleExitFullScreen}
            />
          ) : (
            <div ref={standardPaletteAnchorRef} className="w-full">
              <RhythmicPalette
                uiMode={uiMode}
                onChangeUiMode={handleChangeUiMode}
                onReset={handleReset}
                onAddMeasure={handleAddMeasure}
                isSelectMode={isSelectMode}
                onToggleSelectMode={() => setIsSelectMode((v) => !v)}
                activeDuration={activeDuration}
                onChangeDuration={handleChangeDuration}
                isRestMode={isRestMode}
                onToggleRestMode={() => setIsRestMode((v) => !v)}
                isDotted={isDotted}
                onToggleDotted={handleToggleDotted}
                isTied={isTied}
                onToggleTied={handleToggleTied}
                isTriplet={isTriplet}
                onToggleTriplet={handleToggleTriplet}
                activeAccidental={activeAccidental}
                onChangeAccidental={handleChangeAccidental}
                activeArticulation={activeArticulation}
                onChangeArticulation={handleChangeArticulation}
                activeDynamic={activeDynamic}
                onChangeDynamic={handleChangeDynamic}
                currentMeasureHasRepeatStart={hasRepeatStart}
                currentMeasureHasRepeatEnd={hasRepeatEnd}
                currentMeasureEnding={currentMeasureEnding}
                onToggleEnding={handleToggleEnding}
                onToggleRepeatStart={handleToggleRepeatStart}
                onToggleRepeatEnd={handleToggleRepeatEnd}
                onToggleRepeatMeasure={handleToggleRepeatMeasure}
                onRepeatWholeSong={handleRepeatWholeSong}
                onClearAllRepeats={handleClearAllRepeats}
                selectedNoteLyric={selectedNoteLyric}
                isGliss={isSelectedGliss}
                canToggleGliss={canToggleGliss}
                onToggleGliss={handleToggleGliss}
                onUpdateSelectedNoteLyric={handleUpdateSelectedNoteLyric}
                onDeleteSelected={handleDeleteSelected}
                selection={selection}
                hasClipboard={measureClipboard !== null && measureClipboard.length > 0}
                onCopyMeasure={handleCopyMeasure}
                onPasteMeasure={handlePasteMeasure}
                onMoveMeasureLeft={handleMoveMeasureLeft}
                onMoveMeasureRight={handleMoveMeasureRight}
                canUndo={historyIndex > 0}
                canRedo={historyIndex < history.length - 1}
                onUndo={handleUndo}
                onRedo={handleRedo}
                onOpenHelp={() => setIsHelpModalOpen(true)}
                isBigStaff={isBigStaff}
                onToggleBigStaff={handleToggleBigStaff}
              />
            </div>
          )}

          {/* Big Staff K/1st Grade Friendly Navigation & Playback Toolbar */}
          {isBigStaff && (
            <div className="w-full max-w-5xl mx-auto my-3 bg-linear-to-r from-slate-900 via-indigo-950 to-slate-900 border-2 border-indigo-400/50 rounded-3xl p-3 sm:p-4 shadow-2xl flex flex-wrap items-center justify-between gap-3 text-white select-none">
              {/* Left: Kid-Friendly Big Note Selection Menu */}
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <div className="flex items-center gap-1 sm:gap-1.5 bg-slate-950/80 p-1 sm:p-1.5 rounded-2xl border-2 border-indigo-400/30 shadow-inner">
                  {/* Quarter Note */}
                  <button
                    type="button"
                    onClick={() => {
                      if (isSelectMode && (!selection || selection.itemIndex < 0)) {
                        setIsSelectMode(false);
                      }
                      handleChangeDuration(0.25);
                    }}
                    title="Quarter Note (Ta - 1 Beat)"
                    className={`flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl transition-all cursor-pointer select-none active:scale-95 ${
                      !isRestMode && activeDuration === 0.25
                        ? 'bg-amber-400 text-slate-950 font-black shadow-lg ring-3 ring-amber-300/60 scale-105'
                        : 'bg-slate-800/90 hover:bg-slate-700 text-slate-200 font-bold border border-slate-700 hover:text-white'
                    }`}
                  >
                    <div className="w-6 h-7 flex items-center justify-center">
                      <svg width="24" height="24" viewBox="0 0 24 24" className="stroke-current stroke-[2.5] fill-current">
                        <ellipse cx="8.5" cy="15.5" rx="5.5" ry="4" transform="rotate(-15 8.5 15.5)" />
                        <line x1="14" y1="14.5" x2="14" y2="3.5" strokeWidth="2.5" strokeLinecap="round" />
                      </svg>
                    </div>
                    <div className="flex flex-col items-start leading-tight">
                      <span className="text-xs sm:text-sm font-black">Quarter</span>
                      <span className="text-[12px] font-bold opacity-75">1 Beat</span>
                    </div>
                  </button>

                  {/* Eighth Note */}
                  <button
                    type="button"
                    onClick={() => {
                      if (isSelectMode && (!selection || selection.itemIndex < 0)) {
                        setIsSelectMode(false);
                      }
                      handleChangeDuration(0.125);
                    }}
                    title="Eighth Note (Ti-Ti - 1/2 Beat)"
                    className={`flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl transition-all cursor-pointer select-none active:scale-95 ${
                      !isRestMode && activeDuration === 0.125
                        ? 'bg-amber-400 text-slate-950 font-black shadow-lg ring-3 ring-amber-300/60 scale-105'
                        : 'bg-slate-800/90 hover:bg-slate-700 text-slate-200 font-bold border border-slate-700 hover:text-white'
                    }`}
                  >
                    <div className="w-6 h-7 flex items-center justify-center">
                      <EighthNoteUIIcon className="w-5 h-7 text-current" />
                    </div>
                    <div className="flex flex-col items-start leading-tight">
                      <span className="text-xs sm:text-sm font-black">Eighth</span>
                      <span className="text-[12px] font-bold opacity-75">½ Beat</span>
                    </div>
                  </button>

                  {/* Half Note */}
                  <button
                    type="button"
                    onClick={() => {
                      if (isSelectMode && (!selection || selection.itemIndex < 0)) {
                        setIsSelectMode(false);
                      }
                      handleChangeDuration(0.5);
                    }}
                    title="Half Note (Ta-a - 2 Beats)"
                    className={`flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl transition-all cursor-pointer select-none active:scale-95 ${
                      !isRestMode && activeDuration === 0.5
                        ? 'bg-amber-400 text-slate-950 font-black shadow-lg ring-3 ring-amber-300/60 scale-105'
                        : 'bg-slate-800/90 hover:bg-slate-700 text-slate-200 font-bold border border-slate-700 hover:text-white'
                    }`}
                  >
                    <div className="w-6 h-7 flex items-center justify-center">
                      <svg width="24" height="24" viewBox="0 0 24 24" className="stroke-current stroke-[2.5] fill-none">
                        <ellipse cx="8.5" cy="15.5" rx="5.5" ry="4" transform="rotate(-15 8.5 15.5)" />
                        <line x1="14" y1="14.5" x2="14" y2="3.5" strokeWidth="2.5" strokeLinecap="round" />
                      </svg>
                    </div>
                    <div className="flex flex-col items-start leading-tight">
                      <span className="text-xs sm:text-sm font-black">Half</span>
                      <span className="text-[12px] font-bold opacity-75">2 Beats</span>
                    </div>
                  </button>

                  {/* Whole Note */}
                  <button
                    type="button"
                    onClick={() => {
                      if (isSelectMode && (!selection || selection.itemIndex < 0)) {
                        setIsSelectMode(false);
                      }
                      handleChangeDuration(1);
                    }}
                    title="Whole Note (Ta-a-a-a - 4 Beats)"
                    className={`flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl transition-all cursor-pointer select-none active:scale-95 ${
                      !isRestMode && activeDuration === 1
                        ? 'bg-amber-400 text-slate-950 font-black shadow-lg ring-3 ring-amber-300/60 scale-105'
                        : 'bg-slate-800/90 hover:bg-slate-700 text-slate-200 font-bold border border-slate-700 hover:text-white'
                    }`}
                  >
                    <div className="w-6 h-7 flex items-center justify-center">
                      <svg width="24" height="24" viewBox="0 0 24 24" className="fill-none stroke-current stroke-[2.5]">
                        <ellipse cx="12" cy="12" rx="7.5" ry="5.5" transform="rotate(-15 12 12)" />
                      </svg>
                    </div>
                    <div className="flex flex-col items-start leading-tight">
                      <span className="text-xs sm:text-sm font-black">Whole</span>
                      <span className="text-[12px] font-bold opacity-75">4 Beats</span>
                    </div>
                  </button>

                  {/* Rest Button */}
                  <button
                    type="button"
                    onClick={() => {
                      if (isSelectMode) {
                        setIsSelectMode(false);
                      }
                      setIsRestMode((v) => !v);
                    }}
                    title="Toggle Rest Mode (Silent Beat)"
                    className={`flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl transition-all cursor-pointer select-none active:scale-95 ${
                      isRestMode
                        ? 'bg-rose-500 text-white font-black shadow-lg ring-3 ring-rose-300/60 scale-105'
                        : 'bg-slate-800/90 hover:bg-slate-700 text-slate-200 font-bold border border-slate-700 hover:text-white'
                    }`}
                  >
                    <div className="w-5 h-7 flex items-center justify-center">
                      <RestUIIcon className="w-4.5 h-7 text-current" />
                    </div>
                    <div className="flex flex-col items-start leading-tight">
                      <span className="text-xs sm:text-sm font-black">Rest</span>
                      <span className="text-[12px] font-bold opacity-75">Shh!</span>
                    </div>
                  </button>
                </div>

                {/* Add Bar Button */}
                <button
                  type="button"
                  onClick={() => {
                    handleAddMeasure();
                    const maxM = Math.max(...score.tracks.map((t) => t.measures.length), 1);
                    setBigStaffMeasureIndex(maxM);
                  }}
                  title="Add a new blank bar to your song"
                  className="flex items-center gap-1.5 px-3 sm:px-3.5 py-2 sm:py-2.5 rounded-2xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-300 font-black text-xs sm:text-sm transition-all cursor-pointer shadow-sm active:scale-95"
                >
                  <Plus className="w-4.5 h-4.5" />
                  <span className="hidden sm:inline">Add Bar</span>
                </button>
              </div>

              {/* Center: Big Play / Stop Button + Speed Buddies */}
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  title={isPlaying ? 'Stop Music' : 'Play Music'}
                  className={`flex items-center gap-2 px-5 py-2.5 rounded-2xl font-black text-base transition-all cursor-pointer shadow-lg transform active:scale-95 ${
                    isPlaying
                      ? 'bg-rose-500 hover:bg-rose-600 text-white ring-4 ring-rose-400/40 animate-pulse'
                      : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 ring-4 ring-emerald-300/40'
                  }`}
                >
                  {isPlaying ? (
                    <>
                      <Square className="w-5 h-5 fill-current" />
                      <span>Stop</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-5 h-5 fill-current" />
                      <span>Play</span>
                    </>
                  )}
                </button>

                {/* Speed Buddies (Tempo) */}
                <div className="hidden md:flex items-center gap-1 bg-slate-800/80 p-1 rounded-2xl border border-slate-700/80 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      const next = { ...score, tempo: 72 };
                      pushScoreState(next);
                    }}
                    title="Slow Tempo (Turtle - 72 BPM)"
                    className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                      score.tempo <= 80
                        ? 'bg-amber-500 text-slate-950 shadow-sm'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <span>🐢</span>
                    <span>Slow</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = { ...score, tempo: 96 };
                      pushScoreState(next);
                    }}
                    title="Medium Tempo (Walking - 96 BPM)"
                    className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                      score.tempo > 80 && score.tempo < 115
                        ? 'bg-sky-500 text-white shadow-sm'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <span>🚶</span>
                    <span>Medium</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = { ...score, tempo: 126 };
                      pushScoreState(next);
                    }}
                    title="Fast Tempo (Rabbit - 126 BPM)"
                    className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                      score.tempo >= 115
                        ? 'bg-pink-500 text-white shadow-sm'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <span>🐰</span>
                    <span>Fast</span>
                  </button>
                </div>
              </div>

              {/* Right: Zoom & Close Big Staff */}
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1 bg-slate-800/80 p-1 rounded-2xl border border-slate-700/80">
                  <button aria-label="Zoom Out Big Staff"
                    type="button"
                    onClick={() => setBigStaffZoom((z) => Math.max(1.1, Math.round((z - 0.1) * 100) / 100))}
                    title="Zoom Out Big Staff"
                    className="w-7 h-7 flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-slate-700 transition-colors cursor-pointer text-sm font-black"
                  >
                    −
                  </button>
                  <span className="text-[12px] font-bold text-slate-300 px-1">
                    {Math.round(bigStaffZoom * 100)}%
                  </span>
                  <button aria-label="Zoom In Big Staff"
                    type="button"
                    onClick={() => setBigStaffZoom((z) => Math.min(1.85, Math.round((z + 0.1) * 100) / 100))}
                    title="Zoom In Big Staff"
                    className="w-7 h-7 flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-slate-700 transition-colors cursor-pointer text-sm font-black"
                  >
                    +
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setIsBigStaff(false)}
                  title="Exit Big Staff (Return to standard score view)"
                  className="flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white font-bold text-xs transition-colors cursor-pointer border border-slate-700"
                >
                  <span>Normal Staff</span>
                  <span>✕</span>
                </button>
              </div>
            </div>
          )}

          <ScoreRenderer
              score={score}
              selection={selection}
              onSelect={handleSelect}
              onUpdateTrack={handleUpdateTrack}
              onNoteInsertOrUpdate={(tIdx, mIdx, iIdx, pitch, targetBeat, isDragUpdate, origPitch) =>
                handleNoteInsertOrUpdate(tIdx, mIdx, iIdx, pitch, targetBeat, isDragUpdate, origPitch)
              }
              onPlayPreview={handlePlayPreview}
              onShiftSelectedPitch={shiftSelectedPitch}
              onTransposeMeasure={handleTransposeMeasure}
              onDeleteSelected={handleDeleteSelected}
              onQuickAccidental={handleChangeAccidental}
              isSelectMode={isSelectMode}
              isRestMode={isRestMode}
              uiMode={uiMode}
              viewLayout={viewLayout}
              scoreZoom={isBigStaff ? bigStaffZoom : isFullScreen ? fullScreenZoom : 1}
              activeDuration={activeDuration}
              activeAccidental={activeAccidental}
              activeDotted={isDotted}
              activeTriplet={isTriplet}
              showPitchNames={showPitchNames}
              noteLabelMode={noteLabelMode}
              boomwhackerColors={boomwhackerColors}
              showBeatCounters={showBeatCounters}
              countingMode={countingMode}
              playheadPosition={playheadPosition}
              activePlayingNoteIds={activePlayingNoteIds}
              isBigStaff={isBigStaff}
              bigStaffMeasureIndex={bigStaffMeasureIndex}
              onBigStaffMeasureChange={setBigStaffMeasureIndex}
              onBigStaffAddMeasure={() => {
                handleAddMeasure();
                setBigStaffMeasureIndex((prev) => prev + 1);
              }}
            />

          {/* Visible Site Footer with NY Ed Law § 2-d & Parents' Bill of Rights */}
          {!isFullScreen && (
            <footer className="w-full max-w-5xl mt-12 mb-6 pt-5 pb-8 border-t border-slate-800/80 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400 print:hidden">
              <div className="flex items-center gap-2 text-slate-400 text-xs">
                <span className="font-bold text-slate-300">Mr. Arthur&apos;s Staff Composer</span>
                <span className="opacity-40">•</span>
                <span>Elementary &amp; Middle School Music</span>
                <span className="opacity-40">•</span>
                <span>
                  Instrument sounds: MusyngKite soundfont,{' '}
                  <a
                    href="https://creativecommons.org/licenses/by-sa/3.0/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline hover:text-sky-300"
                  >
                    CC BY-SA 3.0
                  </a>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                <button
                  type="button"
                  onClick={() => setIsEdLawModalOpen(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 hover:text-emerald-200 border border-emerald-500/30 font-semibold transition-all cursor-pointer shadow-xs"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  <span>NY Ed Law § 2-d &amp; Parents&apos; Bill of Rights</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsHelpModalOpen(true)}
                  className="px-2.5 py-1.5 rounded-lg text-slate-400 hover:text-sky-300 hover:bg-slate-800/60 transition-colors cursor-pointer"
                >
                  Help &amp; Shortcuts
                </button>

                <a
                  href="/Dentichorus/index.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1.5 rounded-lg text-slate-500 hover:text-amber-300 hover:bg-slate-800/60 transition-colors text-[12px]"
                >
                  Denti Chorus
                </a>
              </div>
            </footer>
          )}
        </div>
      </main>

      {/* Floating Tool Palette Bar (appears automatically when scrolling down past top palette) */}
      <FloatingToolPalette
        isVisible={!isFullScreen && currentApp === 'staff-composer' && isFloatingPaletteVisible}
        uiMode={uiMode}
        onChangeUiMode={handleChangeUiMode}
        activeDuration={activeDuration}
        onChangeDuration={handleChangeDuration}
        isRestMode={isRestMode}
        onToggleRestMode={() => setIsRestMode((v) => !v)}
        isSelectMode={isSelectMode}
        onToggleSelectMode={() => setIsSelectMode((v) => !v)}
        isDotted={isDotted}
        onToggleDotted={handleToggleDotted}
        isTied={isTied}
        onToggleTied={handleToggleTied}
        isTriplet={isTriplet}
        onToggleTriplet={handleToggleTriplet}
        activeAccidental={activeAccidental}
        onChangeAccidental={handleChangeAccidental}
        activeArticulation={activeArticulation}
        onChangeArticulation={handleChangeArticulation}
        activeDynamic={activeDynamic}
        onChangeDynamic={handleChangeDynamic}
        onAddMeasure={handleAddMeasure}
        onDeleteSelected={handleDeleteSelected}
        canUndo={historyIndex > 0}
        canRedo={historyIndex < history.length - 1}
        onUndo={handleUndo}
        onRedo={handleRedo}
        isPlaying={isPlaying}
        onTogglePlay={handleTogglePlay}
        onScrollToTop={() => {
          const scrollContainer = document.getElementById('staff-composer-main-scroll');
          if (scrollContainer) {
            scrollContainer.scrollTo({ top: 0, behavior: 'smooth' });
          } else {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        }}
      />

      <TrackStrip
        tracks={score.tracks}
        onUpdateTrack={handleUpdateTrack}
        onRemoveTrack={handleRemoveTrack}
        isOpen={isMixerOpen}
        onClose={() => setIsMixerOpen(false)}
        onOpenAddInstrument={() => setIsInstrumentModalOpen(true)}
      />

      <VirtualPiano
        onPlayAndInsertPitch={handlePianoKeyClick}
        boomwhackerColors={boomwhackerColors}
        isOpen={isPianoOpen}
        onToggleOpen={() => setIsPianoOpen((v) => !v)}
      />

      <InstrumentModal
        isOpen={isInstrumentModalOpen}
        onClose={() => setIsInstrumentModalOpen(false)}
        onSelectInstrument={handleAddInstrument}
        onAddGrandPiano={handleAddGrandPiano}
        onOpenDrumBeats={() => setIsDrumBeatsModalOpen(true)}
      />

      <DrumBeatsModal
        isOpen={isDrumBeatsModalOpen}
        onClose={() => setIsDrumBeatsModalOpen(false)}
        onAddDrumTrack={handleAddDrumTrack}
        onApplyToSelectedTrack={handleApplyGrooveToSelectedTrack}
        hasSelectedTrack={selection !== null}
      />

      <TemplatesModal
        isOpen={isTemplatesModalOpen}
        onClose={() => setIsTemplatesModalOpen(false)}
        onSelectScore={(newScore) => {
          setCurrentProjectId(null);
          setEditingAsTeacher(null);
          setScore(newScore);
          setHistory([JSON.parse(JSON.stringify(newScore))]);
          setHistoryIndex(0);
          setSelection({ trackIndex: 0, measureIndex: 0, itemIndex: 0 });
        }}
      />

      <EnsembleTemplatesModal
        isOpen={isEnsembleTemplatesModalOpen}
        onClose={() => setIsEnsembleTemplatesModalOpen(false)}
        onSelectScore={(newScore) => {
          setCurrentProjectId(null);
          setEditingAsTeacher(null);
          setScore(newScore);
          setHistory([JSON.parse(JSON.stringify(newScore))]);
          setHistoryIndex(0);
          setSelection({ trackIndex: 0, measureIndex: 0, itemIndex: 0 });
        }}
      />

      <ShareModal
        isOpen={isShareModalOpen}
        onClose={() => setIsShareModalOpen(false)}
        shareUrl={shareUrl}
        isLoading={isGeneratingShareLink}
        onExportWav={() => soundEngine.exportWav(score)}
      />

      <TransposeModal
        isOpen={isTransposeModalOpen}
        onClose={() => setIsTransposeModalOpen(false)}
        score={score}
        selectedTrackIndex={selection?.trackIndex ?? 0}
        onApplyTranspose={(newScore) => {
          pushScoreState(newScore);
        }}
      />

      {isSecretTheme && currentApp === 'staff-composer' && (
        <React.Suspense fallback={null}>
          <ThanksgivingThemeOverlay onClose={() => setIsSecretTheme(false)} />
        </React.Suspense>
      )}

      {renderSharedAuthAndModals()}
    </div>
    </React.Suspense>
  );
}
