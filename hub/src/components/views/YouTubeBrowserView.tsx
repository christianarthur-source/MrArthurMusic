import React, { useState, useEffect, useRef } from 'react';
import { useRememberedState } from '../../hooks/useRememberedState';
import { useApp } from '../../context/AppContext';
import { cloudSync } from '../../services/cloudSync';
import {
  Video,
  Plus,
  Play,
  ExternalLink,
  Search,
  Sparkles,
  ShieldCheck,
  Maximize2,
  Minimize2,
  Repeat,
  Bookmark,
  BookmarkCheck,
  Trash2,
  Clock,
  Eye,
  Filter,
  Flame,
  CheckCircle2,
  RefreshCw,
  ListPlus,
  ListVideo,
  SkipForward,
  SkipBack,
  Volume2,
  VolumeX,
  Gauge,
  ChevronUp,
  ChevronDown,
  X,
  Shuffle,
  Square,
  SlidersHorizontal,
  HardDrive,
  FolderOpen,
  WifiOff,
  Wand2,
  Download,
  Pencil
} from 'lucide-react';
import { YouTubePlayerPane, type YouTubePlayerHandle } from './YouTubePlayerPane';
import { LocalVideoPane } from './LocalVideoPane';
import {
  type LocalVideo,
  type ConvertStage,
  type ConvertJob,
  VIDEO_ACCEPT,
  listVideos,
  saveVideo,
  removeVideo,
  renameVideo,
  checkPlayable,
  convertVideo,
  prepareConverterOffline,
  newVideoId,
  extOf,
  titleOf,
  formatBytes,
  LOCAL_PREFIX,
  isLocalId,
  localIdOf
} from '../../services/videoLibrary';

interface YouTubeVideoItem {
  id: string;
  youtubeId: string;
  title: string;
  channel: string;
  category: 'rhythm' | 'listening' | 'movement' | 'chorus' | 'song_tale' | 'general';
  grade: string;
  notes: string;
  thumbnail?: string;
  duration?: string;
}

interface YouTubeSearchResult {
  id: string;
  title: string;
  channel: string;
  duration: string;
  thumbnail: string;
  views: string;
  publishedTime?: string;
}

/** A video as stored in a playlist: a copy, so it still plays after leaving the library. */
interface PlaylistItem {
  youtubeId: string;
  title: string;
  channel: string;
  thumbnail?: string;
  duration?: string;
  notes?: string;
}

interface YouTubePlaylist {
  id: string;
  name: string;
  items: PlaylistItem[];
}

/** What is playing from a playlist: a snapshot taken when Play was pressed (shuffled if asked). */
interface PlayQueue {
  playlistId: string;
  name: string;
  items: PlaylistItem[];
  index: number;
}

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5];

const formatTime = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const thumbFor = (item: { youtubeId: string; thumbnail?: string }) =>
  item.thumbnail || `https://img.youtube.com/vi/${item.youtubeId}/hqdefault.jpg`;

/** Stand-in picture for a sound file or a My Videos item that is on another device. */
const LOCAL_THUMB =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" fill="#1c1917"/>' +
      '<rect x="125" y="62" width="70" height="56" rx="8" fill="none" stroke="#a8a29e" stroke-width="6"/>' +
      '<path d="M148 78 L174 90 L148 102 Z" fill="#a8a29e"/></svg>'
  );

const CONVERT_STAGE_TEXT: Record<ConvertStage, string> = {
  loading: 'Getting the converter ready',
  checking: 'Reading the file',
  converting: 'Converting to MP4'
};

const DEFAULT_VIDEOS: YouTubeVideoItem[] = [
  {
    id: 'yt-1',
    youtubeId: 'Wz_f9B4pPtg',
    title: 'In the Hall of the Mountain King — Line Rider Music Visualization',
    channel: 'DoodleChaos',
    category: 'listening',
    grade: 'All Grades',
    notes: 'Terrific visual demonstration of crescendo and accelerando for Edvard Grieg.',
    duration: '2:35'
  },
  {
    id: 'yt-2',
    youtubeId: 'b_p4Fh6iM1g',
    title: 'Body Percussion Classroom Play-Along: Level 1 (Clap, Snap, Pat, Stomp)',
    channel: 'Music with Mr. DelGaudio',
    category: 'rhythm',
    grade: 'Grades 1–3',
    notes: 'Great 4-minute active rhythm warmup before instrument transition.',
    duration: '3:45'
  },
  {
    id: 'yt-3',
    youtubeId: 'zB4n2m8Xv9A',
    title: 'John Feierabend Song Tale: "The Crabfish" Pitch Matching Story',
    channel: 'First Steps in Music',
    category: 'song_tale',
    grade: 'Grades K–2',
    notes: 'Engaging expressive folk tale reinforcing head voice and listening posture.',
    duration: '4:12'
  },
  {
    id: 'yt-4',
    youtubeId: '9bZkp7q19f0',
    title: 'Choral Warm-Up: Resonant Vowels & Energetic Breath',
    channel: 'Choir Central',
    category: 'chorus',
    grade: '6th Chorus',
    notes: 'Lip trill and open Italian vowel exercises for 6th-grade choir rehearsal.',
    duration: '5:20'
  },
  {
    id: 'yt-5',
    youtubeId: 'm2uTFMSR46Y',
    title: 'Carnival of the Animals: The Swan (Saint-Saëns Cello Visualizer)',
    channel: 'HALIDONMUSIC',
    category: 'listening',
    grade: 'Grades 2–5',
    notes: 'Legato phrasing, timbre of the cello, and expressive musical storytelling.',
    duration: '3:15'
  },
  {
    id: 'yt-6',
    youtubeId: 'qQvI5nIqR_I',
    title: 'Boomwhackers Classroom Play-Along: "Dance of the Sugar Plum Fairy"',
    channel: 'Musication',
    category: 'rhythm',
    grade: 'Grades 3–6',
    notes: 'Color-coded boomwhacker score matching 8-note diatonic tubes.',
    duration: '2:10'
  }
];

const CURATED_SEARCH_SUGGESTIONS = [
  'Body Percussion Play Along',
  'Boomwhackers Elementary',
  'Carnival of the Animals Saint-Saens',
  'Peter and the Wolf Prokofiev',
  'Kodály Rhythm Flashcards Ta Ti-Ti',
  'Elementary Vocal Warmups Head Voice',
  'Line Rider Beethoven',
  'Orff Schulwerk Xylophone Lesson'
];

export const YouTubeBrowserView: React.FC = () => {
  const { showToast } = useApp();

  // Persistent library storage
  const [videos, setVideos] = useState<YouTubeVideoItem[]>(() => {
    try {
      const stored = localStorage.getItem('mth_youtube_videos');
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('mth_youtube_videos', JSON.stringify(videos));
      cloudSync.markDirty('mth_youtube_videos');
    } catch (e) {
      console.error('Failed to save videos to localStorage', e);
    }
  }, [videos]);

  const [activeVideo, setActiveVideo] = useRememberedState<{
    id: string;
    youtubeId: string;
    title: string;
    channel: string;
    category?: string;
    grade?: string;
    notes?: string;
  }>('youtube.defaultVideo', {
    id: 'yt-default',
    youtubeId: 'caAVbyTCptw',
    title: 'Calm | Serene Meditative Music for Late Nights - Relaxing Ambient Music',
    channel: 'Astral Ambience',
    category: 'listening',
    grade: 'All Grades',
    notes: 'Calm background music for arrival, work time and clean-up.'
  });

  const [mainTab, setMainTab] = useRememberedState<'search' | 'library' | 'local' | 'playlists'>('youtube.mainTab', 'library');
  const [searchQuery, setSearchQuery] = useRememberedState('youtube.search', 'Boomwhackers elementary music');
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useRememberedState<YouTubeSearchResult[]>('youtube.results', []);
  const [hasSearched, setHasSearched] = useRememberedState('youtube.searched', false);

  // Ad Blocker & Classroom Protection Mode
  const [adBlockEnabled, setAdBlockEnabled] = useRememberedState('youtube.noCookie', true);
  const [isTheaterMode, setIsTheaterMode] = useRememberedState('youtube.theater', false);
  const [isLooping, setIsLooping] = useRememberedState('youtube.loop', false);

  // Player controls (YouTube IFrame API). Volume is remembered; speed and A–B reset per video.
  const [volume, setVolume] = useRememberedState('youtube.volume', 100);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [pointA, setPointA] = useState<number | null>(null);
  const [abLoop, setAbLoop] = useState<{ a: number; b: number } | null>(null);
  const [playerApiOk, setPlayerApiOk] = useState(true);
  const playerHandle = useRef<YouTubePlayerHandle>(null);

  // Audio Enhancer window (boost, leveling, karaoke; Chrome tab-audio sharing). It reports on/off here.
  const canEnhance = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia;
  const [enhancerOn, setEnhancerOn] = useState(false);
  useEffect(() => {
    if (!('BroadcastChannel' in window)) return;
    const ch = new BroadcastChannel('staffroom-audio-enhancer');
    ch.onmessage = (e) => {
      if (e.data?.type === 'status') setEnhancerOn(!!e.data.active);
    };
    ch.postMessage({ type: 'ping' });
    return () => ch.close();
  }, []);
  const openEnhancer = () => {
    const win = window.open(
      `${import.meta.env.BASE_URL}audio-enhancer.html`,
      'staffroom-audio-enhancer',
      'popup,width=460,height=720'
    );
    if (!win) showToast('Your browser blocked the Audio Enhancer window. Allow pop-ups for this site and try again.', 'info');
  };

  // Playlists (synced like the library) and what is playing from one
  const [playlists, setPlaylists] = useState<YouTubePlaylist[]>(() => {
    try {
      const stored = localStorage.getItem('mth_youtube_playlists');
      const parsed = stored ? JSON.parse(stored) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const playlistsChanged = useRef(false);
  useEffect(() => {
    // Only save after a real change, so opening the screen never overwrites the cloud copy.
    if (!playlistsChanged.current) return;
    try {
      localStorage.setItem('mth_youtube_playlists', JSON.stringify(playlists));
      cloudSync.markDirty('mth_youtube_playlists');
    } catch (e) {
      console.error('Failed to save playlists', e);
    }
  }, [playlists]);
  const updatePlaylists = (fn: (lists: YouTubePlaylist[]) => YouTubePlaylist[]) => {
    playlistsChanged.current = true;
    setPlaylists(fn);
  };

  const [selectedPlaylistId, setSelectedPlaylistId] = useRememberedState<string | null>('youtube.playlist', null);
  const [queue, setQueue] = useRememberedState<PlayQueue | null>('youtube.queue', null);
  const [autoAdvance, setAutoAdvance] = useRememberedState('youtube.autoAdvance', true);
  const [pickerFor, setPickerFor] = useState<PlaylistItem | null>(null);
  const [newPlaylistName, setNewPlaylistName] = useState('');

  // My Videos: files from this device (IndexedDB), playable with no internet or when YouTube is blocked
  const [localVideos, setLocalVideos] = useState<LocalVideo[]>([]);
  const refreshLocal = () => listVideos().then(setLocalVideos).catch(() => {});
  useEffect(() => {
    refreshLocal();
  }, []);
  const localById = new Map(localVideos.map((v) => [v.id, v]));
  const fileInput = useRef<HTMLInputElement>(null);
  const playAfterImport = useRef(false);
  const [importing, setImporting] = useState<{
    name: string;
    index: number;
    total: number;
    stage: ConvertStage | 'opening';
    ratio: number;
  } | null>(null);
  const convertJob = useRef<ConvertJob | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [storageInfo, setStorageInfo] = useState<{ used: number; free: number } | null>(null);
  const [converterReady, setConverterReady] = useState<boolean | null>(null);
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  useEffect(() => {
    navigator.storage
      ?.estimate?.()
      .then((e) => setStorageInfo({ used: e.usage || 0, free: Math.max(0, (e.quota || 0) - (e.usage || 0)) }))
      .catch(() => {});
  }, [localVideos]);
  useEffect(() => {
    // Is the converter already saved for offline use on this device?
    if (!('caches' in window)) return;
    const base = `${import.meta.env.BASE_URL}ffmpeg/`;
    fetch(`${base}core/manifest.json`)
      .then((r) => r.json())
      .then(async (m) => {
        const files = [`${base}core/${m.core}`, ...m.wasmParts.map((p: string) => `${base}core/${p}`)];
        const hits = await Promise.all(files.map((f) => caches.match(f)));
        setConverterReady(hits.every(Boolean));
      })
      .catch(() => setConverterReady(false));
  }, []);

  const localVideoItem = (v: LocalVideo) => ({
    id: 'local-' + v.id,
    youtubeId: LOCAL_PREFIX + v.id,
    title: v.title,
    channel: 'My Videos (this device)',
    category: 'my video',
    grade: v.fileType,
    notes: ''
  });

  const playLocal = (v: LocalVideo) => chooseVideo(localVideoItem(v));

  /** Adds files to My Videos, converting the ones this browser cannot play. */
  const importFiles = async (files: File[]) => {
    if (importing || files.length === 0) return;
    const added: LocalVideo[] = [];
    const failed: string[] = [];
    let sessionOnly = 0;
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const base = { name: file.name, index: i + 1, total: files.length };
      setImporting({ ...base, stage: 'opening', ratio: 0 });
      try {
        let blob: Blob = file;
        let converted = false;
        let check = await checkPlayable(file, file.name);
        if (!check.playable) {
          const job = convertVideo(
            file,
            (stage) => setImporting((cur) => (cur ? { ...cur, stage, ratio: 0 } : cur)),
            (ratio) => setImporting((cur) => (cur ? { ...cur, ratio } : cur))
          );
          convertJob.current = job;
          const result = await job.promise;
          convertJob.current = null;
          blob = result.blob;
          converted = true;
          check = await checkPlayable(blob, `video.${result.ext}`);
          if (!check.playable) throw new Error('still not playable');
        }
        const video: LocalVideo = {
          id: newVideoId(),
          title: titleOf(file.name),
          fileName: file.name,
          fileType: (extOf(file.name) || 'video').toUpperCase(),
          size: blob.size,
          duration: check.duration,
          thumbnail: check.thumbnail,
          audioOnly: check.audioOnly,
          converted,
          addedAt: Date.now() + i,
          blob
        };
        if (!(await saveVideo(video))) sessionOnly++;
        added.push(video);
      } catch (err) {
        convertJob.current = null;
        if ((err as Error).message === 'cancelled') break;
        console.warn('Could not add video', file.name, err);
        failed.push(file.name);
      }
    }
    setImporting(null);
    await refreshLocal();
    if (added.length) {
      if (playAfterImport.current) playLocal(added[0]);
      showToast(
        added.length === 1 ? `Added "${added[0].title}" to My Videos` : `Added ${added.length} videos to My Videos`,
        'success'
      );
    }
    playAfterImport.current = false;
    if (sessionOnly)
      showToast('This computer is out of storage space, so some videos will only play until you close the Hub.', 'info');
    if (failed.length) showToast(`Could not open ${failed.join(', ')}. The file may be damaged or protected.`, 'info');
  };

  /** Re-makes a stored video as MP4 (for files that play without sound or picture). */
  const reconvertLocal = async (v: LocalVideo) => {
    if (importing) return;
    setImporting({ name: v.fileName, index: 1, total: 1, stage: 'loading', ratio: 0 });
    try {
      const job = convertVideo(
        new File([v.blob], v.fileName, { type: v.blob.type }),
        (stage) => setImporting((cur) => (cur ? { ...cur, stage, ratio: 0 } : cur)),
        (ratio) => setImporting((cur) => (cur ? { ...cur, ratio } : cur)),
        true
      );
      convertJob.current = job;
      const result = await job.promise;
      const check = await checkPlayable(result.blob, `video.${result.ext}`);
      await saveVideo({
        ...v,
        blob: result.blob,
        size: result.blob.size,
        converted: true,
        duration: check.duration || v.duration,
        thumbnail: check.thumbnail || v.thumbnail,
        audioOnly: check.audioOnly
      });
      await refreshLocal();
      if (activeVideo.youtubeId === LOCAL_PREFIX + v.id) setActiveVideo({ ...localVideoItem(v) });
      showToast(`"${v.title}" converted to MP4`, 'success');
    } catch (err) {
      if ((err as Error).message !== 'cancelled') showToast(`Could not convert "${v.title}": ${(err as Error).message}`, 'info');
    } finally {
      convertJob.current = null;
      setImporting(null);
    }
  };

  const deleteLocal = async (v: LocalVideo) => {
    const inPlaylists = playlists.some((pl) => pl.items.some((i) => i.youtubeId === LOCAL_PREFIX + v.id));
    if (
      !window.confirm(
        `Remove "${v.title}" from My Videos on this computer?${inPlaylists ? ' It is also taken out of your playlists.' : ''} The original file on your computer is not touched.`
      )
    )
      return;
    await removeVideo(v.id);
    if (inPlaylists)
      updatePlaylists((lists) =>
        lists.map((pl) => ({ ...pl, items: pl.items.filter((i) => i.youtubeId !== LOCAL_PREFIX + v.id) }))
      );
    await refreshLocal();
    showToast('Removed from My Videos', 'info');
  };

  const commitRename = async (v: LocalVideo, title: string) => {
    setRenamingId(null);
    const clean = title.trim();
    if (!clean || clean === v.title) return;
    await renameVideo(v.id, clean);
    updatePlaylists((lists) =>
      lists.map((pl) => ({
        ...pl,
        items: pl.items.map((i) => (i.youtubeId === LOCAL_PREFIX + v.id ? { ...i, title: clean } : i))
      }))
    );
    if (activeVideo.youtubeId === LOCAL_PREFIX + v.id) setActiveVideo({ ...activeVideo, title: clean });
    await refreshLocal();
  };

  const getConverterReady = async () => {
    setConverterReady(null);
    try {
      await prepareConverterOffline();
      setConverterReady(true);
      showToast('The video converter is saved on this device and works offline.', 'success');
    } catch {
      setConverterReady(false);
      showToast('Could not download the converter. Check the internet connection and try again.', 'info');
    }
  };

  const openFilePicker = (playFirst: boolean) => {
    playAfterImport.current = playFirst;
    fileInput.current?.click();
  };

  const thumbOf = (item: { youtubeId: string; thumbnail?: string }): string =>
    isLocalId(item.youtubeId) ? localById.get(localIdOf(item.youtubeId))?.thumbnail || LOCAL_THUMB : thumbFor(item);

  // Library Filtering
  const [selectedCategory, setSelectedCategory] = useRememberedState<string>('youtube.category', 'all');
  const [libraryFilterQuery, setLibraryFilterQuery] = useRememberedState('youtube.libraryFilter', '');

  // Add Video Modal
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [newUrl, setNewUrl] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<YouTubeVideoItem['category']>('rhythm');
  const [newGrade, setNewGrade] = useState('Grades 3–5');
  const [newNotes, setNewNotes] = useState('');

  const parseYoutubeId = (url: string): string => {
    const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/;
    const match = url.match(regExp);
    return match && match[2].length === 11 ? match[2] : url.trim();
  };

  // Perform live YouTube search
  const performLiveSearch = async (query: string) => {
    if (!query.trim()) return;
    setIsSearching(true);
    setHasSearched(true);

    try {
      const res = await cloudSync.hubFetch(`/api/hub/youtube-search?q=${encodeURIComponent(query.trim())}`);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      if (data.results && Array.isArray(data.results) && data.results.length > 0) {
        setSearchResults(data.results);
      } else {
        // Fallback curated matching if YouTube search parser yielded empty
        setSearchResults(
          DEFAULT_VIDEOS.map((v) => ({
            id: v.youtubeId,
            title: v.title,
            channel: v.channel,
            duration: v.duration || '3:30',
            thumbnail: `https://img.youtube.com/vi/${v.youtubeId}/hqdefault.jpg`,
            views: 'Curated'
          }))
        );
      }
    } catch (err) {
      console.warn('YouTube search API error, loading curated fallback', err);
      // Friendly fallback to ensure the UI is never empty
      setSearchResults(
        DEFAULT_VIDEOS.map((v) => ({
          id: v.youtubeId,
          title: v.title,
          channel: v.channel,
          duration: v.duration || '3:30',
          thumbnail: `https://img.youtube.com/vi/${v.youtubeId}/hqdefault.jpg`,
          views: 'Classroom Tested'
        }))
      );
      showToast('Live YouTube search is unavailable right now. Showing classroom picks instead.', 'info');
    } finally {
      setIsSearching(false);
    }
  };

  // Search on first visit; after that, the last search and its results are remembered
  useEffect(() => {
    if (searchResults.length === 0 && navigator.onLine) performLiveSearch(searchQuery || 'Boomwhackers elementary music');
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    performLiveSearch(searchQuery);
  };

  const handleSelectSearchResult = (result: YouTubeSearchResult) => {
    chooseVideo({
      id: 'yt-live-' + result.id,
      youtubeId: result.id,
      title: result.title,
      channel: result.channel,
      category: 'general',
      grade: 'All Grades',
      notes: `Discovered via YouTube Search. Duration: ${result.duration}`
    });
    showToast(`Loaded "${result.title.slice(0, 30)}..." in Ad-Free Theater`, 'success');
  };

  const handleSaveToLibrary = (result: YouTubeSearchResult) => {
    if (videos.some((v) => v.youtubeId === result.id)) {
      showToast('Video is already in your library!', 'info');
      return;
    }

    const newItem: YouTubeVideoItem = {
      id: 'yt-' + Date.now().toString(36),
      youtubeId: result.id,
      title: result.title,
      channel: result.channel,
      category: 'listening',
      grade: 'Grades K–6',
      notes: `Saved from YouTube search. Duration: ${result.duration}`,
      thumbnail: result.thumbnail,
      duration: result.duration
    };

    setVideos([newItem, ...videos]);
    showToast(`Saved to Classroom Library`, 'success');
  };

  const handleAddVideo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUrl.trim() || !newTitle.trim()) return;

    const ytId = parseYoutubeId(newUrl.trim());
    const newItem: YouTubeVideoItem = {
      id: 'yt-' + Date.now().toString(36),
      youtubeId: ytId,
      title: newTitle.trim(),
      channel: 'Custom Resource',
      category: newCategory,
      grade: newGrade,
      notes: newNotes.trim()
    };

    setVideos([newItem, ...videos]);
    chooseVideo({
      id: newItem.id,
      youtubeId: ytId,
      title: newItem.title,
      channel: newItem.channel,
      category: newItem.category,
      grade: newItem.grade,
      notes: newItem.notes
    });
    setIsAddOpen(false);
    setNewUrl('');
    setNewTitle('');
    setNewNotes('');
    showToast('YouTube video added to library', 'success');
  };

  const handleDeleteVideo = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setVideos(videos.filter((v) => v.id !== id));
    showToast('Video removed from library', 'info');
  };

  /** Play a video picked by hand: this ends any playlist that was playing. */
  const chooseVideo = (v: typeof activeVideo) => {
    setQueue(null);
    setActiveVideo(v);
  };

  const playQueueAt = (q: PlayQueue, index: number) => {
    const item = q.items[index];
    if (!item) return;
    setQueue({ ...q, index });
    setActiveVideo({
      id: 'yt-pl-' + item.youtubeId,
      youtubeId: item.youtubeId,
      title: item.title,
      channel: item.channel,
      category: 'playlist',
      grade: q.name,
      notes: item.notes
    });
  };

  const startPlaylist = (pl: YouTubePlaylist, shuffle = false, from = 0) => {
    if (pl.items.length === 0) {
      showToast('This playlist is empty. Add videos with the playlist button on any video.', 'info');
      return;
    }
    const items = [...pl.items];
    if (shuffle) {
      for (let i = items.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [items[i], items[j]] = [items[j], items[i]];
      }
    }
    playQueueAt({ playlistId: pl.id, name: pl.name, items, index: 0 }, shuffle ? 0 : from);
    showToast(`Playing "${pl.name}"${shuffle ? ' (shuffled)' : ''}`, 'success');
  };

  const isLocalActive = isLocalId(activeVideo.youtubeId);

  const handleLocalUnavailable = (reason: 'missing' | 'unplayable') => {
    if (reason !== 'missing' || !queue || !autoAdvance) return;
    showToast(`"${activeVideo.title}" is on another computer. Skipping to the next video.`, 'info');
    setTimeout(handleVideoEnded, 1500);
  };

  const handleVideoEnded = () => {
    if (!queue || !autoAdvance) return;
    if (queue.index + 1 < queue.items.length) playQueueAt(queue, queue.index + 1);
    else showToast(`Playlist "${queue.name}" finished`, 'info');
  };

  const createPlaylist = (name: string, firstItem?: PlaylistItem) => {
    const clean = name.trim();
    if (!clean) return;
    const id = 'pl-' + Date.now().toString(36);
    updatePlaylists((lists) => [...lists, { id, name: clean, items: firstItem ? [firstItem] : [] }]);
    setSelectedPlaylistId(id);
    showToast(firstItem ? `Created "${clean}" and added the video` : `Created playlist "${clean}"`, 'success');
  };

  const togglePlaylistItem = (playlistId: string, item: PlaylistItem) => {
    updatePlaylists((lists) =>
      lists.map((pl) => {
        if (pl.id !== playlistId) return pl;
        const has = pl.items.some((i) => i.youtubeId === item.youtubeId);
        return {
          ...pl,
          items: has ? pl.items.filter((i) => i.youtubeId !== item.youtubeId) : [...pl.items, item]
        };
      })
    );
  };

  const moveItem = (playlistId: string, index: number, dir: -1 | 1) => {
    updatePlaylists((lists) =>
      lists.map((pl) => {
        if (pl.id !== playlistId) return pl;
        const to = index + dir;
        if (to < 0 || to >= pl.items.length) return pl;
        const items = [...pl.items];
        [items[index], items[to]] = [items[to], items[index]];
        return { ...pl, items };
      })
    );
  };

  const removeItem = (playlistId: string, index: number) => {
    updatePlaylists((lists) =>
      lists.map((pl) => (pl.id === playlistId ? { ...pl, items: pl.items.filter((_, i) => i !== index) } : pl))
    );
  };

  const renamePlaylist = (playlistId: string, name: string) => {
    updatePlaylists((lists) => lists.map((pl) => (pl.id === playlistId ? { ...pl, name } : pl)));
  };

  const deletePlaylist = (pl: YouTubePlaylist) => {
    if (!window.confirm(`Delete the playlist "${pl.name}"? The videos stay in your library.`)) return;
    updatePlaylists((lists) => lists.filter((l) => l.id !== pl.id));
    if (queue?.playlistId === pl.id) setQueue(null);
    if (selectedPlaylistId === pl.id) setSelectedPlaylistId(null);
    showToast('Playlist deleted', 'info');
  };

  // Speed and the A–B section belong to one video.
  useEffect(() => {
    setSpeed(1);
    setPointA(null);
    setAbLoop(null);
  }, [activeVideo.youtubeId]);

  const markA = () => {
    const t = playerHandle.current?.getCurrentTime() ?? 0;
    setPointA(t);
    setAbLoop(null);
    showToast(`Loop start (A) set at ${formatTime(t)}. Now play to the end point and press B.`, 'info');
  };

  const markB = () => {
    if (pointA === null) return;
    const t = playerHandle.current?.getCurrentTime() ?? 0;
    if (t <= pointA + 0.5) {
      showToast('B has to come after A. Play a little further, then press B.', 'info');
      return;
    }
    setAbLoop({ a: pointA, b: t });
    playerHandle.current?.seekTo(pointA);
    showToast(`Looping ${formatTime(pointA)} – ${formatTime(t)}`, 'success');
  };

  const clearAB = () => {
    setPointA(null);
    setAbLoop(null);
  };

  const selectedPlaylist = playlists.find((pl) => pl.id === selectedPlaylistId) || null;

  const filteredLibrary = videos.filter((v) => {
    const matchesCat = selectedCategory === 'all' || v.category === selectedCategory;
    const matchesSearch =
      !libraryFilterQuery ||
      v.title.toLowerCase().includes(libraryFilterQuery.toLowerCase()) ||
      v.notes.toLowerCase().includes(libraryFilterQuery.toLowerCase()) ||
      v.channel.toLowerCase().includes(libraryFilterQuery.toLowerCase());
    return matchesCat && matchesSearch;
  });

  // The remembered video loads paused; a video picked during this visit plays right away.
  const videoOnOpen = useRef(activeVideo);

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6 animate-in fade-in duration-200">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-stone-200 dark:border-stone-800">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-black text-stone-900 dark:text-white flex items-center gap-2.5">
              <span className="p-2 rounded-2xl bg-gradient-to-tr from-rose-500 to-amber-500 text-white shadow-md">
                <Video className="w-5 h-5" />
              </span>
              <span>Classroom YouTube Resource Hub</span>
            </h1>

            {/* Ad-Blocker Badge */}
            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border transition-colors ${
                adBlockEnabled
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
                  : 'bg-stone-100 dark:bg-stone-800 border-stone-300 dark:border-stone-700 text-stone-600 dark:text-stone-400'
              }`}
              title="Ad-Free Classroom Mode: Strips cookies, blocks ads/tracking, suppresses external recommendations, and removes intrusive popups."
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Ad-Free Guard {adBlockEnabled ? 'ON' : 'OFF'}</span>
            </div>
          </div>
          <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 mt-1">
            Search YouTube, play ad-free in classroom theater mode, play video files from this computer (even offline), and mix both in playlists.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Ad-Blocker Toggle */}
          <button
            onClick={() => {
              setAdBlockEnabled(!adBlockEnabled);
              showToast(
                !adBlockEnabled ? 'Ad-Free Classroom Guard Enabled' : 'Ad-Free Classroom Guard Disabled',
                'info'
              );
            }}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-all ${
              adBlockEnabled
                ? 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700 shadow-xs'
                : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 border-stone-300 hover:bg-stone-200'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{adBlockEnabled ? 'Ad Blocker Active' : 'Enable Ad Blocker'}</span>
          </button>

          <button
            onClick={() => openFilePicker(true)}
            disabled={!!importing}
            className="px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-all"
            title="Play a video or sound file from this computer (works offline and when YouTube is blocked)"
          >
            <FolderOpen className="w-4 h-4" />
            <span>Play a video file</span>
          </button>
          <input
            ref={fileInput}
            type="file"
            accept={VIDEO_ACCEPT}
            multiple
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files || []);
              e.target.value = '';
              importFiles(files);
            }}
          />

          <button
            onClick={() => setIsAddOpen(true)}
            className="px-3.5 py-1.5 rounded-xl bg-stone-900 hover:bg-black dark:bg-stone-100 dark:hover:bg-white dark:text-stone-900 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>Add Link</span>
          </button>
        </div>
      </div>

      {/* Main Video Theater & Player Section */}
      <div className={`space-y-3 ${isTheaterMode ? 'max-w-6xl mx-auto' : ''}`}>
        {/* The Player Box */}
        <div className="relative rounded-3xl overflow-hidden shadow-2xl bg-black border border-stone-800 aspect-video group">
          {isLocalActive ? (
            <LocalVideoPane
              ref={playerHandle}
              localId={localIdOf(activeVideo.youtubeId)}
              title={activeVideo.title}
              autoplay={activeVideo !== videoOnOpen.current}
              volume={volume}
              muted={muted}
              rate={speed}
              loop={isLooping}
              abLoop={abLoop}
              onEnded={handleVideoEnded}
              onUnavailable={handleLocalUnavailable}
            />
          ) : (
          <YouTubePlayerPane
            ref={playerHandle}
            videoId={activeVideo.youtubeId}
            title={activeVideo.title}
            autoplay={activeVideo !== videoOnOpen.current}
            noCookie={adBlockEnabled}
            volume={volume}
            muted={muted}
            rate={speed}
            loop={isLooping}
            abLoop={abLoop}
            onEnded={handleVideoEnded}
            onApiStatus={setPlayerApiOk}
          />
          )}

          {/* Ad-Block Watermark Badge in top corner */}
          {adBlockEnabled && !isLocalActive && (
            <div className="absolute top-3 left-3 bg-black/80 backdrop-blur-md px-2.5 py-1 rounded-xl text-[10px] font-bold text-emerald-400 border border-emerald-500/30 flex items-center gap-1.5 shadow-md pointer-events-none opacity-85 group-hover:opacity-100 transition-opacity">
              <ShieldCheck className="w-3 h-3 text-emerald-400" />
              <span>Ad-Free Theater</span>
            </div>
          )}
        </div>

        {/* Video Control Bar & Meta */}
        <div className="p-4 sm:p-5 rounded-3xl bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-lg text-[10px] font-extrabold uppercase bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-200/60 dark:border-rose-800">
                {activeVideo.category || 'General'}
              </span>
              {activeVideo.grade && (
                <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300">
                  {activeVideo.grade}
                </span>
              )}
              <span className="text-xs text-stone-400 font-medium">
                Channel: <strong className="text-stone-700 dark:text-stone-300">{activeVideo.channel}</strong>
              </span>
            </div>

            <h2 className="text-base sm:text-lg font-black text-stone-900 dark:text-white leading-snug">
              {activeVideo.title}
            </h2>

            {activeVideo.notes && (
              <p className="text-xs text-stone-500 dark:text-stone-400 font-serif italic">
                Teaching note: {activeVideo.notes}
              </p>
            )}
          </div>

          {/* Controls: Theater mode, Loop, Open on YouTube */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Loop Toggle */}
            <button
              onClick={() => {
                setIsLooping(!isLooping);
                showToast(!isLooping ? 'Video looping enabled for drill' : 'Looping disabled', 'info');
              }}
              className={`p-2.5 rounded-2xl border text-xs font-semibold flex items-center gap-1.5 transition-all ${
                isLooping
                  ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 text-amber-700 dark:text-amber-300'
                  : 'bg-stone-100 dark:bg-stone-800 border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-400'
              }`}
              title="Repeat video continuously (ideal for rhythm warmups)"
            >
              <Repeat className="w-4 h-4" />
              <span className="hidden sm:inline">Loop {isLooping ? 'ON' : 'OFF'}</span>
            </button>

            {/* Theater Mode Toggle */}
            <button
              onClick={() => setIsTheaterMode(!isTheaterMode)}
              className={`p-2.5 rounded-2xl border text-xs font-semibold flex items-center gap-1.5 transition-all ${
                isTheaterMode
                  ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-300 text-indigo-700 dark:text-indigo-300'
                  : 'bg-stone-100 dark:bg-stone-800 border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-400'
              }`}
              title="Toggle Classroom Theater View"
            >
              {isTheaterMode ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              <span className="hidden sm:inline">{isTheaterMode ? 'Compact' : 'Theater'}</span>
            </button>

            {/* Save to library if not already saved */}
            {isLocalActive ? (
              <div className="px-3 py-2 rounded-2xl bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 text-xs font-bold flex items-center gap-1.5 border border-sky-200 dark:border-sky-800">
                <HardDrive className="w-4 h-4" />
                <span>On this device</span>
              </div>
            ) : !videos.some((v) => v.youtubeId === activeVideo.youtubeId) ? (
              <button
                onClick={() =>
                  handleSaveToLibrary({
                    id: activeVideo.youtubeId,
                    title: activeVideo.title,
                    channel: activeVideo.channel,
                    duration: 'Classroom',
                    thumbnail: `https://img.youtube.com/vi/${activeVideo.youtubeId}/hqdefault.jpg`,
                    views: 'Saved'
                  })
                }
                className="px-3 py-2 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs"
              >
                <Bookmark className="w-4 h-4" />
                <span>Save to Library</span>
              </button>
            ) : (
              <div className="px-3 py-2 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 text-xs font-bold flex items-center gap-1.5 border border-emerald-200 dark:border-emerald-800">
                <BookmarkCheck className="w-4 h-4" />
                <span>In Library</span>
              </div>
            )}

            <button
              onClick={() =>
                setPickerFor({
                  youtubeId: activeVideo.youtubeId,
                  title: activeVideo.title,
                  channel: activeVideo.channel,
                  notes: activeVideo.notes
                })
              }
              className="p-2.5 rounded-2xl bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:text-rose-600 border border-stone-200 dark:border-stone-700 text-xs font-semibold flex items-center gap-1.5"
              title="Add this video to a playlist"
            >
              <ListPlus className="w-4 h-4" />
              <span className="hidden sm:inline">Playlist</span>
            </button>

            {!isLocalActive && (
            <a
              href={`https://www.youtube.com/watch?v=${activeVideo.youtubeId}`}
              target="_blank"
              rel="noreferrer"
              className="p-2.5 rounded-2xl bg-stone-100 dark:bg-stone-800 text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 border border-stone-200 dark:border-stone-700"
              title="Open source in YouTube tab"
            >
              <ExternalLink className="w-4 h-4" />
            </a>
            )}
          </div>
        </div>

        {/* Sound & practice controls: volume, speed, A–B section loop */}
        <div className="p-3 sm:p-4 rounded-3xl bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 shadow-xs flex flex-col lg:flex-row lg:items-center gap-3 lg:gap-6 text-xs">
          <div className="flex items-center gap-2 min-w-0 lg:w-64">
            <button
              onClick={() => setMuted(!muted)}
              className={`p-2 rounded-xl border ${
                muted
                  ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 text-rose-600'
                  : 'bg-stone-100 dark:bg-stone-800 border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300'
              }`}
              title={muted ? 'Unmute' : 'Mute'}
              aria-label={muted ? 'Unmute' : 'Mute'}
            >
              {muted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={volume}
              onChange={(e) => {
                setVolume(Number(e.target.value));
                if (muted) setMuted(false);
              }}
              className="flex-1 accent-rose-600"
              aria-label="Video volume"
            />
            <span className="w-10 text-right font-bold tabular-nums text-stone-600 dark:text-stone-300">{volume}%</span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-extrabold uppercase text-[10px] text-stone-400 flex items-center gap-1 mr-1">
              <Gauge className="w-3.5 h-3.5" /> Speed
            </span>
            {SPEEDS.map((r) => (
              <button
                key={r}
                onClick={() => setSpeed(r)}
                className={`px-2.5 py-1 rounded-xl font-bold tabular-nums transition-all ${
                  speed === r
                    ? 'bg-stone-900 text-white dark:bg-white dark:text-stone-900'
                    : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200'
                }`}
                title={r === 1 ? 'Normal speed' : `${r * 100}% speed (pitch stays the same)`}
              >
                {r === 1 ? '1×' : `${r}×`}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-extrabold uppercase text-[10px] text-stone-400 flex items-center gap-1 mr-1">
              <Repeat className="w-3.5 h-3.5" /> Section
            </span>
            <button
              onClick={markA}
              className={`px-2.5 py-1 rounded-xl font-bold ${
                pointA !== null
                  ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                  : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200'
              }`}
              title="Mark where the repeated section starts (the video's current spot)"
            >
              A{pointA !== null ? ` ${formatTime(pointA)}` : ''}
            </button>
            <button
              onClick={markB}
              disabled={pointA === null}
              className={`px-2.5 py-1 rounded-xl font-bold disabled:opacity-40 ${
                abLoop
                  ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                  : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200'
              }`}
              title="Mark where the section ends; it then repeats from A"
            >
              B{abLoop ? ` ${formatTime(abLoop.b)}` : ''}
            </button>
            {pointA !== null && (
              <button
                onClick={clearAB}
                className="p-1 rounded-lg text-stone-400 hover:text-rose-600"
                title="Stop repeating the section"
                aria-label="Clear section loop"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            {abLoop && <span className="text-amber-700 dark:text-amber-300 font-semibold">Repeating</span>}
          </div>

          <button
            onClick={openEnhancer}
            disabled={!canEnhance}
            className={`lg:ml-auto px-3 py-2 rounded-xl font-bold flex items-center gap-1.5 border disabled:opacity-40 ${
              enhancerOn
                ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 text-emerald-700 dark:text-emerald-300'
                : 'bg-stone-100 dark:bg-stone-800 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:bg-stone-200'
            }`}
            title={
              canEnhance
                ? 'Volume boost, leveling and karaoke (opens a small window; Chrome only)'
                : 'The Audio Enhancer needs Chrome on a computer or Chromebook'
            }
          >
            <SlidersHorizontal className="w-4 h-4" />
            {enhancerOn ? 'Enhancer ON' : 'Enhance audio'}
          </button>

          {!playerApiOk && !isLocalActive && online && (
            <p className="text-[11px] text-amber-700 dark:text-amber-300">
              YouTube's player controls could not load here, so volume, speed and sections are off. Videos still play.
            </p>
          )}
        </div>

        {!isLocalActive && (!online || !playerApiOk) && (
          <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex flex-wrap items-center gap-3 text-xs text-amber-800 dark:text-amber-200">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span className="flex-1 min-w-[12rem]">
              {online
                ? 'YouTube may be blocked on this network. Videos saved in My Videos still play.'
                : 'No internet connection, so YouTube videos cannot play. Videos saved in My Videos still play.'}
            </span>
            <button
              onClick={() => setMainTab('local')}
              className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold flex items-center gap-1.5"
            >
              <HardDrive className="w-3.5 h-3.5" /> Open My Videos
            </button>
          </div>
        )}

        {importing && (
          <div className="p-3 rounded-2xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 space-y-2 text-xs text-sky-900 dark:text-sky-100" role="status">
            <div className="flex items-center gap-2">
              <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
              <span className="font-bold truncate flex-1">
                {importing.total > 1 ? `${importing.index} of ${importing.total}: ` : ''}
                {importing.name}
              </span>
              <span className="shrink-0">
                {importing.stage === 'opening' ? 'Opening' : CONVERT_STAGE_TEXT[importing.stage]}
                {importing.stage === 'converting' && importing.ratio > 0 ? ` ${Math.round(importing.ratio * 100)}%` : '…'}
              </span>
              {importing.stage !== 'opening' && (
                <button
                  onClick={() => convertJob.current?.cancel()}
                  className="px-2 py-1 rounded-lg bg-white dark:bg-stone-800 border border-sky-200 dark:border-sky-800 font-bold"
                >
                  Cancel
                </button>
              )}
            </div>
            {importing.stage === 'converting' && (
              <div className="h-1.5 rounded-full bg-sky-100 dark:bg-sky-900 overflow-hidden">
                <div className="h-full bg-sky-600 transition-all" style={{ width: `${Math.round(importing.ratio * 100)}%` }} />
              </div>
            )}
            {importing.stage !== 'opening' && (
              <p className="text-[11px] text-sky-700 dark:text-sky-300">
                This file type needs converting so every browser can play it. It stays on this computer; long videos can take a few minutes.
              </p>
            )}
          </div>
        )}

        {/* Playlist queue */}
        {queue && (
          <div className="p-3 sm:p-4 rounded-3xl bg-rose-50/60 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 space-y-3">
            <div className="flex flex-wrap items-center gap-2 justify-between">
              <div className="flex items-center gap-2 text-xs min-w-0">
                <ListVideo className="w-4 h-4 text-rose-600 shrink-0" />
                <span className="font-black text-stone-900 dark:text-white truncate">{queue.name}</span>
                <span className="text-stone-500 shrink-0">
                  {queue.index + 1} of {queue.items.length}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => playQueueAt(queue, queue.index - 1)}
                  disabled={queue.index === 0}
                  className="p-2 rounded-xl bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 disabled:opacity-40"
                  title="Previous video"
                  aria-label="Previous video"
                >
                  <SkipBack className="w-4 h-4" />
                </button>
                <button
                  onClick={() => playQueueAt(queue, queue.index + 1)}
                  disabled={queue.index + 1 >= queue.items.length}
                  className="p-2 rounded-xl bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 disabled:opacity-40"
                  title="Next video"
                  aria-label="Next video"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
                <label className="flex items-center gap-1.5 px-2 text-xs font-semibold text-stone-600 dark:text-stone-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoAdvance}
                    onChange={(e) => setAutoAdvance(e.target.checked)}
                    className="accent-rose-600"
                  />
                  Play next automatically
                </label>
                <button
                  onClick={() => setQueue(null)}
                  className="px-2.5 py-2 rounded-xl bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-xs font-bold flex items-center gap-1"
                  title="Stop playing this playlist (the current video stays)"
                >
                  <Square className="w-3.5 h-3.5" /> End playlist
                </button>
              </div>
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {queue.items.map((item, i) => (
                <button
                  key={`${item.youtubeId}-${i}`}
                  onClick={() => playQueueAt(queue, i)}
                  className={`shrink-0 w-40 text-left rounded-2xl overflow-hidden border transition-all ${
                    i === queue.index
                      ? 'border-rose-500 ring-2 ring-rose-500/30 bg-white dark:bg-stone-900'
                      : 'border-stone-200 dark:border-stone-800 bg-white/70 dark:bg-stone-900/70 opacity-80 hover:opacity-100'
                  }`}
                >
                  <div className="relative aspect-video bg-black">
                    <img src={thumbOf(item)} alt="" className="w-full h-full object-cover" loading="lazy" />
                    <span className="absolute top-1 left-1 bg-black/75 text-white text-[10px] font-bold px-1.5 rounded">
                      {i + 1}
                    </span>
                  </div>
                  <p className="px-2 py-1.5 text-[11px] font-semibold line-clamp-2 text-stone-800 dark:text-stone-200">
                    {item.title}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Tabs: "Search YouTube" vs "Classroom Library" */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-200 dark:border-stone-800 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setMainTab('search')}
              className={`px-4 py-2 rounded-2xl text-xs font-black flex items-center gap-2 transition-all ${
                mainTab === 'search'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 hover:bg-stone-200'
              }`}
            >
              <Search className="w-4 h-4" />
              <span>Search YouTube</span>
            </button>

            <button
              onClick={() => setMainTab('library')}
              className={`px-4 py-2 rounded-2xl text-xs font-black flex items-center gap-2 transition-all ${
                mainTab === 'library'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 hover:bg-stone-200'
              }`}
            >
              <Bookmark className="w-4 h-4" />
              <span>Classroom Library ({videos.length})</span>
            </button>

            <button
              onClick={() => setMainTab('local')}
              className={`px-4 py-2 rounded-2xl text-xs font-black flex items-center gap-2 transition-all ${
                mainTab === 'local'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 hover:bg-stone-200'
              }`}
              title="Video files saved on this computer: they play offline and when YouTube is blocked"
            >
              <HardDrive className="w-4 h-4" />
              <span>My Videos ({localVideos.length})</span>
            </button>

            <button
              onClick={() => setMainTab('playlists')}
              className={`px-4 py-2 rounded-2xl text-xs font-black flex items-center gap-2 transition-all ${
                mainTab === 'playlists'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 hover:bg-stone-200'
              }`}
            >
              <ListVideo className="w-4 h-4" />
              <span>Playlists ({playlists.length})</span>
            </button>
          </div>

          {mainTab === 'library' && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
              {['all', 'rhythm', 'listening', 'movement', 'chorus', 'song_tale'].map((cat) => (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-2.5 py-1 rounded-xl capitalize font-bold text-xs transition-all ${
                    selectedCategory === cat
                      ? 'bg-stone-900 text-white dark:bg-white dark:text-stone-900'
                      : 'text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800'
                  }`}
                >
                  {cat.replace('_', ' ')}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Tab 1: Live YouTube Search Section */}
        {mainTab === 'search' && (
          <div className="space-y-5">
            {/* Search Input Bar */}
            <form onSubmit={handleSearchSubmit} className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-5 h-5 absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search any YouTube video for classroom (e.g. Boomwhackers, Saint-Saëns, Body Percussion)..."
                  className="w-full pl-11 pr-4 py-3 bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 rounded-2xl text-xs sm:text-sm shadow-xs focus:ring-2 focus:ring-rose-500 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={isSearching}
                className="px-5 py-3 rounded-2xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold flex items-center gap-2 shadow-xs transition-all shrink-0"
              >
                {isSearching ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                <span>{isSearching ? 'Searching...' : 'Search'}</span>
              </button>
            </form>

            {/* Quick Topic Suggestions */}
            <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
              <span className="text-[11px] font-extrabold uppercase text-stone-400 flex items-center gap-1 shrink-0">
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                Teacher Ideas:
              </span>
              {CURATED_SEARCH_SUGGESTIONS.map((topic) => (
                <button
                  key={topic}
                  onClick={() => {
                    setSearchQuery(topic);
                    performLiveSearch(topic);
                  }}
                  className="px-3 py-1 rounded-xl bg-stone-100 hover:bg-rose-50 hover:text-rose-600 dark:bg-stone-800 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 text-stone-600 dark:text-stone-300 text-xs font-semibold whitespace-nowrap transition-colors border border-stone-200/60 dark:border-stone-700"
                >
                  {topic}
                </button>
              ))}
            </div>

            {/* Live Search Results Grid */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-stone-400">
                  {isSearching
                    ? 'Fetching YouTube Results...'
                    : `Search Results for "${searchQuery}" (${searchResults.length})`}
                </h3>
                <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" /> All videos play ad-free & distraction-free
                </span>
              </div>

              {isSearching ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {[1, 2, 3, 4, 5, 6].map((idx) => (
                    <div
                      key={idx}
                      className="rounded-3xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 p-4 space-y-3 animate-pulse"
                    >
                      <div className="aspect-video bg-stone-200 dark:bg-stone-800 rounded-2xl" />
                      <div className="h-4 bg-stone-200 dark:bg-stone-800 rounded w-3/4" />
                      <div className="h-3 bg-stone-200 dark:bg-stone-800 rounded w-1/2" />
                    </div>
                  ))}
                </div>
              ) : searchResults.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {searchResults.map((result) => {
                    const isCurrent = activeVideo.youtubeId === result.id;
                    const isSaved = videos.some((v) => v.youtubeId === result.id);

                    return (
                      <div
                        key={result.id}
                        className={`group relative rounded-3xl overflow-hidden bg-white dark:bg-stone-900 border transition-all duration-200 flex flex-col justify-between ${
                          isCurrent
                            ? 'border-rose-500 shadow-md ring-2 ring-rose-500/20'
                            : 'border-stone-200/80 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700 hover:shadow-md'
                        }`}
                      >
                        {/* Thumbnail Container */}
                        <div
                          onClick={() => handleSelectSearchResult(result)}
                          className="relative aspect-video bg-black cursor-pointer overflow-hidden"
                        >
                          <img
                            src={result.thumbnail}
                            alt={result.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            loading="lazy"
                          />
                          <div className="absolute inset-0 bg-black/25 group-hover:bg-black/10 transition-colors flex items-center justify-center">
                            <div className="w-11 h-11 rounded-full bg-rose-600/90 group-hover:bg-rose-600 text-white flex items-center justify-center shadow-lg transform group-hover:scale-110 transition-transform">
                              <Play className="w-5 h-5 fill-current ml-0.5" />
                            </div>
                          </div>

                          {/* Duration Badge */}
                          {result.duration && (
                            <div className="absolute bottom-2 right-2 bg-black/80 px-2 py-0.5 rounded-lg text-[10px] font-bold text-white flex items-center gap-1">
                              <Clock className="w-2.5 h-2.5" />
                              <span>{result.duration}</span>
                            </div>
                          )}

                          {/* Ad-Free Tag */}
                          <div className="absolute top-2 left-2 bg-emerald-600/90 text-white px-2 py-0.5 rounded-lg text-[10px] font-black flex items-center gap-1 shadow-sm">
                            <ShieldCheck className="w-3 h-3" />
                            <span>Ad-Free</span>
                          </div>
                        </div>

                        {/* Video Info */}
                        <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                          <div onClick={() => handleSelectSearchResult(result)} className="cursor-pointer">
                            <h4 className="text-xs sm:text-sm font-bold text-stone-900 dark:text-white line-clamp-2 leading-snug group-hover:text-rose-600 transition-colors">
                              {result.title}
                            </h4>
                            <p className="text-[11px] text-stone-400 mt-1 line-clamp-1">
                              {result.channel} {result.views ? `• ${result.views}` : ''}
                            </p>
                          </div>

                          {/* Card Actions */}
                          <div className="flex items-center justify-between pt-2 border-t border-stone-100 dark:border-stone-800 gap-2">
                            <button
                              onClick={() => handleSelectSearchResult(result)}
                              className="px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-800 dark:text-stone-200 text-xs font-bold flex items-center gap-1 transition-all"
                            >
                              <Play className="w-3.5 h-3.5 fill-current" />
                              <span>Play Ad-Free</span>
                            </button>

                            <button
                              onClick={() =>
                                setPickerFor({
                                  youtubeId: result.id,
                                  title: result.title,
                                  channel: result.channel,
                                  thumbnail: result.thumbnail,
                                  duration: result.duration
                                })
                              }
                              className="ml-auto p-1.5 rounded-xl text-stone-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              title="Add to a playlist"
                              aria-label="Add to a playlist"
                            >
                              <ListPlus className="w-4 h-4" />
                            </button>

                            <button
                              onClick={() => handleSaveToLibrary(result)}
                              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 transition-all ${
                                isSaved
                                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-200'
                                  : 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 hover:bg-rose-100'
                              }`}
                            >
                              {isSaved ? <BookmarkCheck className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                              <span>{isSaved ? 'Saved' : 'Add'}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="p-8 text-center bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800">
                  <p className="text-sm text-stone-500">No YouTube results found. Try another search query!</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 2: Saved Classroom Library */}
        {mainTab === 'library' && (
          <div className="space-y-4">
            {/* Filter Search */}
            <div className="relative max-w-md">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
              <input
                type="text"
                value={libraryFilterQuery}
                onChange={(e) => setLibraryFilterQuery(e.target.value)}
                placeholder="Filter saved videos by title or note..."
                className="w-full pl-9 pr-3 py-2 bg-stone-100 dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700 rounded-2xl text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredLibrary.map((video) => {
                const isSelected = video.youtubeId === activeVideo.youtubeId;
                const thumb = video.thumbnail || `https://img.youtube.com/vi/${video.youtubeId}/hqdefault.jpg`;

                return (
                  <div
                    key={video.id}
                    onClick={() =>
                      chooseVideo({
                        id: video.id,
                        youtubeId: video.youtubeId,
                        title: video.title,
                        channel: video.channel,
                        category: video.category,
                        grade: video.grade,
                        notes: video.notes
                      })
                    }
                    className={`group rounded-3xl overflow-hidden border cursor-pointer transition-all duration-200 flex flex-col justify-between ${
                      isSelected
                        ? 'bg-rose-50/50 dark:bg-rose-950/40 border-rose-500 shadow-md ring-2 ring-rose-500/20'
                        : 'bg-white dark:bg-stone-900 border-stone-200/80 dark:border-stone-800 hover:border-stone-300 hover:shadow-md'
                    }`}
                  >
                    <div className="relative aspect-video bg-black overflow-hidden">
                      <img
                        src={thumb}
                        alt={video.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        loading="lazy"
                      />
                      <div className="absolute inset-0 bg-black/20 group-hover:bg-black/5 transition-colors flex items-center justify-center">
                        <div
                          className={`w-10 h-10 rounded-full flex items-center justify-center shadow-lg ${
                            isSelected ? 'bg-rose-600 text-white' : 'bg-black/60 text-white'
                          }`}
                        >
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        </div>
                      </div>

                      <div className="absolute top-2 left-2 bg-rose-600 text-white px-2 py-0.5 rounded-lg text-[10px] font-black uppercase">
                        {video.category}
                      </div>

                      <div className="absolute bottom-2 right-2 bg-black/80 text-white px-2 py-0.5 rounded-lg text-[10px] font-bold">
                        {video.grade}
                      </div>
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between gap-2">
                      <div>
                        <h4 className="text-xs sm:text-sm font-bold text-stone-900 dark:text-white line-clamp-2 leading-snug">
                          {video.title}
                        </h4>
                        <p className="text-[11px] text-stone-400 mt-1 line-clamp-1">{video.channel}</p>
                        {video.notes && (
                          <p className="text-[11px] text-stone-500 dark:text-stone-400 font-serif italic mt-1.5 line-clamp-2">
                            "{video.notes}"
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-stone-100 dark:border-stone-800">
                        <span className="text-[11px] font-bold text-rose-600 flex items-center gap-1">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" /> Play Ad-Free
                        </span>

                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setPickerFor({
                              youtubeId: video.youtubeId,
                              title: video.title,
                              channel: video.channel,
                              thumbnail: video.thumbnail,
                              duration: video.duration,
                              notes: video.notes
                            });
                          }}
                          className="ml-auto p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                          title="Add to a playlist"
                          aria-label="Add to a playlist"
                        >
                          <ListPlus className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={(e) => handleDeleteVideo(video.id, e)}
                          className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                          title="Remove from saved library"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Tab: My Videos (files on this device) */}
      {mainTab === 'local' && (
        <div
          className={`space-y-4 rounded-3xl transition-all ${dragOver ? 'ring-4 ring-sky-400/60 bg-sky-50/60 dark:bg-sky-950/30' : ''}`}
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes('Files')) return;
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={(e) => {
            if (e.currentTarget === e.target) setDragOver(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            importFiles(Array.from(e.dataTransfer.files || []));
          }}
        >
          <div className="p-4 rounded-3xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 flex flex-col md:flex-row md:items-center gap-3">
            <div className="flex-1 space-y-1 text-xs text-stone-600 dark:text-stone-300">
              <p className="font-bold text-stone-900 dark:text-white text-sm flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-sky-600" /> Videos saved on this computer
              </p>
              <p>
                Add video or sound files (MP4, MOV, WebM, MKV, AVI, WMV, FLV, MPEG, 3GP, MP3, WAV and more), or drag them
                here. They play with no internet and when YouTube is blocked, and you can mix them into playlists with
                YouTube videos. Files that browsers cannot play are converted to MP4 on this computer.
              </p>
              <p className="text-[11px] text-stone-400">
                Saved only in this browser on this device (not synced, not uploaded).
                {storageInfo && ` Using ${formatBytes(storageInfo.used)}, about ${formatBytes(storageInfo.free)} free.`}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <button
                onClick={() => openFilePicker(false)}
                disabled={!!importing}
                className="px-4 py-2 rounded-2xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> Add video files
              </button>
              <button
                onClick={getConverterReady}
                disabled={converterReady === null || !online}
                className={`px-3 py-2 rounded-2xl border text-xs font-bold flex items-center gap-1.5 disabled:opacity-60 ${
                  converterReady
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                    : 'bg-stone-100 dark:bg-stone-800 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:bg-stone-200'
                }`}
                title="Download the video converter (about 32 MB) once so unusual file types can also be converted offline"
              >
                {converterReady ? <CheckCircle2 className="w-4 h-4" /> : <Download className="w-4 h-4" />}
                {converterReady === null ? 'Checking…' : converterReady ? 'Converter works offline' : 'Save converter for offline'}
              </button>
            </div>
          </div>

          {localVideos.length === 0 ? (
            <button
              onClick={() => openFilePicker(false)}
              className="w-full p-10 rounded-3xl border-2 border-dashed border-stone-300 dark:border-stone-700 text-center text-sm text-stone-500 hover:border-sky-400 hover:text-sky-600"
            >
              <FolderOpen className="w-8 h-8 mx-auto mb-2" />
              No videos yet. Click here or drop video files on this area.
            </button>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {localVideos.map((v) => {
                const isSelected = activeVideo.youtubeId === LOCAL_PREFIX + v.id;
                return (
                  <div
                    key={v.id}
                    className={`group rounded-3xl overflow-hidden border transition-all flex flex-col ${
                      isSelected
                        ? 'bg-sky-50/50 dark:bg-sky-950/30 border-sky-500 ring-2 ring-sky-500/20 shadow-md'
                        : 'bg-white dark:bg-stone-900 border-stone-200/80 dark:border-stone-800 hover:shadow-md'
                    }`}
                  >
                    <button onClick={() => playLocal(v)} className="relative aspect-video bg-black overflow-hidden" title="Play">
                      <img src={v.thumbnail || LOCAL_THUMB} alt="" className="w-full h-full object-cover" />
                      <span className="absolute inset-0 flex items-center justify-center bg-black/20 group-hover:bg-black/5">
                        <span className="w-10 h-10 rounded-full bg-sky-600/90 text-white flex items-center justify-center shadow-lg">
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        </span>
                      </span>
                      <span className="absolute top-2 left-2 bg-sky-600 text-white px-2 py-0.5 rounded-lg text-[10px] font-black">
                        {v.fileType}
                        {v.converted ? ' → MP4' : ''}
                      </span>
                      {v.duration > 0 && (
                        <span className="absolute bottom-2 right-2 bg-black/80 text-white px-2 py-0.5 rounded-lg text-[10px] font-bold">
                          {formatTime(v.duration)}
                        </span>
                      )}
                    </button>
                    <div className="p-3 flex-1 flex flex-col gap-2">
                      {renamingId === v.id ? (
                        <input
                          autoFocus
                          defaultValue={v.title}
                          onBlur={(e) => commitRename(v, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                            if (e.key === 'Escape') setRenamingId(null);
                          }}
                          className="text-xs font-bold px-2 py-1 rounded-lg border border-sky-300 bg-white dark:bg-stone-800"
                          aria-label="Video name"
                        />
                      ) : (
                        <h4 className="text-xs sm:text-sm font-bold text-stone-900 dark:text-white line-clamp-2 leading-snug">{v.title}</h4>
                      )}
                      <p className="text-[11px] text-stone-400 truncate" title={v.fileName}>
                        {v.fileName} · {formatBytes(v.size)}
                      </p>
                      <div className="flex items-center gap-1 pt-2 mt-auto border-t border-stone-100 dark:border-stone-800">
                        <button
                          onClick={() => playLocal(v)}
                          className="px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-800 dark:text-stone-200 text-xs font-bold flex items-center gap-1"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" /> Play
                        </button>
                        <button
                          onClick={() => setPickerFor({ youtubeId: LOCAL_PREFIX + v.id, title: v.title, channel: 'My Videos (this device)', duration: v.duration ? formatTime(v.duration) : undefined })}
                          className="ml-auto p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          title="Add to a playlist"
                          aria-label="Add to a playlist"
                        >
                          <ListPlus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setRenamingId(v.id)}
                          className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800"
                          title="Rename"
                          aria-label="Rename"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {!v.converted && (
                          <button
                            onClick={() => reconvertLocal(v)}
                            disabled={!!importing}
                            className="p-1.5 rounded-lg text-stone-400 hover:text-sky-600 hover:bg-sky-50 dark:hover:bg-sky-950/40 disabled:opacity-40"
                            title="No sound or no picture? Convert to MP4 so this browser plays it"
                            aria-label="Convert to MP4"
                          >
                            <Wand2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          onClick={() => deleteLocal(v)}
                          className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          title="Remove from My Videos"
                          aria-label="Remove from My Videos"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Playlists */}
      {mainTab === 'playlists' && (
        <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-4">
          <div className="space-y-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createPlaylist(newPlaylistName);
                setNewPlaylistName('');
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={newPlaylistName}
                onChange={(e) => setNewPlaylistName(e.target.value)}
                placeholder="New playlist, e.g. Grade 2 warm-ups"
                className="flex-1 min-w-0 px-3 py-2 bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 rounded-2xl text-xs"
              />
              <button
                type="submit"
                disabled={!newPlaylistName.trim()}
                className="px-3 py-2 rounded-2xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1"
              >
                <Plus className="w-4 h-4" /> Create
              </button>
            </form>

            {playlists.length === 0 ? (
              <p className="p-4 text-xs text-stone-500 bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800">
                No playlists yet. Name one above, then add videos with the{' '}
                <ListPlus className="inline w-3.5 h-3.5" /> button on any video.
              </p>
            ) : (
              <div className="space-y-1.5">
                {playlists.map((pl) => (
                  <button
                    key={pl.id}
                    onClick={() => setSelectedPlaylistId(pl.id)}
                    className={`w-full text-left px-3 py-2.5 rounded-2xl border flex items-center gap-2 text-xs transition-all ${
                      selectedPlaylist?.id === pl.id
                        ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-400 text-rose-700 dark:text-rose-300'
                        : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300 hover:border-stone-300'
                    }`}
                  >
                    <ListVideo className="w-4 h-4 shrink-0" />
                    <span className="font-bold truncate flex-1">{pl.name}</span>
                    <span className="text-stone-400 shrink-0">{pl.items.length}</span>
                    {queue?.playlistId === pl.id && <Play className="w-3.5 h-3.5 fill-current text-rose-600 shrink-0" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            {selectedPlaylist ? (
              <div className="rounded-3xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 p-4 space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={selectedPlaylist.name}
                    onChange={(e) => renamePlaylist(selectedPlaylist.id, e.target.value)}
                    onBlur={(e) => {
                      if (!e.target.value.trim()) renamePlaylist(selectedPlaylist.id, 'Untitled playlist');
                    }}
                    className="flex-1 min-w-[12rem] text-base font-black bg-transparent border-b border-transparent hover:border-stone-300 focus:border-rose-500 focus:outline-none text-stone-900 dark:text-white"
                    aria-label="Playlist name"
                  />
                  <button
                    onClick={() => startPlaylist(selectedPlaylist)}
                    className="px-3.5 py-2 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5"
                  >
                    <Play className="w-4 h-4 fill-current" /> Play all
                  </button>
                  <button
                    onClick={() => startPlaylist(selectedPlaylist, true)}
                    className="px-3 py-2 rounded-2xl bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-200 text-xs font-bold flex items-center gap-1.5"
                  >
                    <Shuffle className="w-4 h-4" /> Shuffle
                  </button>
                  <button
                    onClick={() => deletePlaylist(selectedPlaylist)}
                    className="p-2 rounded-2xl text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    title="Delete playlist"
                    aria-label="Delete playlist"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {selectedPlaylist.items.length === 0 ? (
                  <p className="text-xs text-stone-500">
                    Empty. Open your Classroom Library, My Videos or search results and press <ListPlus className="inline w-3.5 h-3.5" /> on a
                    video to add it here.
                  </p>
                ) : (
                  <ol className="space-y-2">
                    {selectedPlaylist.items.map((item, i) => {
                      const isPlaying =
                        queue?.playlistId === selectedPlaylist.id && activeVideo.youtubeId === item.youtubeId;
                      return (
                        <li
                          key={item.youtubeId}
                          className={`flex items-center gap-3 p-2 rounded-2xl border ${
                            isPlaying
                              ? 'border-rose-400 bg-rose-50/60 dark:bg-rose-950/30'
                              : 'border-stone-200 dark:border-stone-800'
                          }`}
                        >
                          <span className="w-5 text-center text-xs font-bold text-stone-400">{i + 1}</span>
                          <button
                            onClick={() => startPlaylist(selectedPlaylist, false, i)}
                            className="relative w-28 shrink-0 aspect-video rounded-xl overflow-hidden bg-black group"
                            title="Play the playlist from here"
                          >
                            <img src={thumbOf(item)} alt="" className="w-full h-full object-cover" loading="lazy" />
                            <span className="absolute inset-0 flex items-center justify-center bg-black/20 group-hover:bg-black/0">
                              <Play className="w-5 h-5 text-white fill-current" />
                            </span>
                          </button>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-bold text-stone-900 dark:text-white line-clamp-2">{item.title}</p>
                            <p className="text-[11px] text-stone-400 truncate">
                              {item.channel}
                              {item.duration ? ` · ${item.duration}` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              onClick={() => moveItem(selectedPlaylist.id, i, -1)}
                              disabled={i === 0}
                              className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-30"
                              title="Move up"
                              aria-label="Move up"
                            >
                              <ChevronUp className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => moveItem(selectedPlaylist.id, i, 1)}
                              disabled={i === selectedPlaylist.items.length - 1}
                              className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-30"
                              title="Move down"
                              aria-label="Move down"
                            >
                              <ChevronDown className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => removeItem(selectedPlaylist.id, i)}
                              className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              title="Remove from playlist"
                              aria-label="Remove from playlist"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>
            ) : (
              <div className="p-8 text-center rounded-3xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 text-sm text-stone-500">
                {playlists.length ? 'Pick a playlist on the left.' : 'Create your first playlist on the left.'}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add to Playlist Modal */}
      {pickerFor && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPickerFor(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-stone-900 rounded-3xl p-6 max-w-sm w-full shadow-2xl border border-stone-200 dark:border-stone-800 space-y-4"
            role="dialog"
            aria-label="Add to playlist"
          >
            <div className="flex items-start gap-3">
              <img src={thumbOf(pickerFor)} alt="" className="w-20 aspect-video object-cover rounded-lg shrink-0" />
              <div className="min-w-0">
                <h3 className="text-sm font-black text-stone-900 dark:text-white">Add to playlist</h3>
                <p className="text-[11px] text-stone-500 line-clamp-2">{pickerFor.title}</p>
              </div>
            </div>

            {playlists.length > 0 && (
              <div className="space-y-1.5 max-h-64 overflow-y-auto">
                {playlists.map((pl) => {
                  const has = pl.items.some((i) => i.youtubeId === pickerFor.youtubeId);
                  return (
                    <label
                      key={pl.id}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 text-xs cursor-pointer hover:bg-stone-50 dark:hover:bg-stone-800"
                    >
                      <input
                        type="checkbox"
                        checked={has}
                        onChange={() => togglePlaylistItem(pl.id, pickerFor)}
                        className="accent-rose-600 w-4 h-4"
                      />
                      <span className="font-bold flex-1 truncate text-stone-800 dark:text-stone-200">{pl.name}</span>
                      <span className="text-stone-400">{pl.items.length}</span>
                    </label>
                  );
                })}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                createPlaylist(newPlaylistName, pickerFor);
                setNewPlaylistName('');
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={newPlaylistName}
                onChange={(e) => setNewPlaylistName(e.target.value)}
                placeholder="New playlist name"
                className="flex-1 min-w-0 px-3 py-2 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl text-xs"
              />
              <button
                type="submit"
                disabled={!newPlaylistName.trim()}
                className="px-3 py-2 rounded-xl bg-rose-600 disabled:opacity-40 text-white text-xs font-bold"
              >
                Create
              </button>
            </form>

            <div className="flex justify-end">
              <button
                onClick={() => setPickerFor(null)}
                className="px-4 py-2 rounded-xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 text-xs font-bold"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Custom Video Modal */}
      {isAddOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleAddVideo}
            className="bg-white dark:bg-stone-900 rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl border border-stone-200 dark:border-stone-800 space-y-4"
          >
            <h3 className="text-lg font-bold text-stone-900 dark:text-white">Add Classroom Video</h3>

            <div>
              <label className="text-xs font-bold uppercase text-stone-400 block mb-1">
                YouTube URL or Video ID
              </label>
              <input
                type="text"
                value={newUrl}
                onChange={(e) => setNewUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=... or ID"
                className="w-full text-xs px-3 py-2 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl"
                required
              />
            </div>

            <div>
              <label className="text-xs font-bold uppercase text-stone-400 block mb-1">Title</label>
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Body Percussion Ta and Ti-Ti"
                className="w-full text-xs px-3 py-2 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold uppercase text-stone-400 block mb-1">Category</label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as any)}
                  className="w-full text-xs px-3 py-2 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl"
                >
                  <option value="rhythm">Rhythm Play-Along</option>
                  <option value="listening">Music Listening / Line Rider</option>
                  <option value="movement">Folk Dance / Movement</option>
                  <option value="chorus">Choral Warmup</option>
                  <option value="song_tale">Song Tale / Story</option>
                  <option value="general">General Music</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-bold uppercase text-stone-400 block mb-1">Grade</label>
                <input
                  type="text"
                  value={newGrade}
                  onChange={(e) => setNewGrade(e.target.value)}
                  placeholder="e.g. Grades 3–5"
                  className="w-full text-xs px-3 py-2 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-bold uppercase text-stone-400 block mb-1">Teaching Notes</label>
              <textarea
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                rows={2}
                placeholder="e.g. Great for transition between recorder testing..."
                className="w-full text-xs px-3 py-2 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsAddOpen(false)}
                className="px-4 py-2 rounded-xl text-stone-600 dark:text-stone-300 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-sm"
              >
                Save Video
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
