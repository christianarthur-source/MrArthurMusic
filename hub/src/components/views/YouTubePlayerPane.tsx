import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';

/**
 * The Classroom YouTube player, driven through YouTube's IFrame Player API so the Hub can set the
 * volume and speed, loop a section (A–B) and know when a video ends (to play the next one in a
 * playlist). YouTube's audio itself stays inside YouTube's frame: the page cannot process it.
 *
 * If the API script cannot load (a filter, offline), a plain embed is shown instead so videos still play;
 * the Hub's controls then have no effect and `onApiStatus(false)` lets the screen say so.
 */

interface YTPlayer {
  loadVideoById(o: { videoId: string; startSeconds?: number }): void;
  cueVideoById(o: { videoId: string; startSeconds?: number }): void;
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  setVolume(v: number): void;
  mute(): void;
  unMute(): void;
  setPlaybackRate(r: number): void;
  destroy(): void;
}

const YT_ENDED = 0;
const YT_PLAYING = 1;

let apiPromise: Promise<any> | null = null;

function loadYouTubeApi(): Promise<any> {
  const w = window as any;
  if (w.YT?.Player) return Promise.resolve(w.YT);
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    const previous = w.onYouTubeIframeAPIReady;
    w.onYouTubeIframeAPIReady = () => {
      previous?.();
      resolve(w.YT);
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.onerror = () => {
      apiPromise = null;
      script.remove();
      reject(new Error('YouTube player API could not load'));
    };
    document.head.appendChild(script);
    // A filter can also answer with an empty page instead of an error: give up after 12 s.
    setTimeout(() => {
      if (!w.YT?.Player) reject(new Error('YouTube player API timed out'));
    }, 12000);
  });
  return apiPromise;
}

export interface YouTubePlayerHandle {
  getCurrentTime(): number;
  getDuration(): number;
  seekTo(seconds: number): void;
}

interface Props {
  videoId: string;
  title: string;
  autoplay: boolean;
  noCookie: boolean;
  volume: number; // 0–100
  muted: boolean;
  rate: number;
  loop: boolean;
  abLoop: { a: number; b: number } | null;
  onEnded: () => void;
  onApiStatus?: (ok: boolean) => void;
}

export const YouTubePlayerPane = forwardRef<YouTubePlayerHandle, Props>((props, ref) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const readyRef = useRef(false);
  const loadedIdRef = useRef<string | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const [apiFailed, setApiFailed] = useState(false);

  const applyAudio = () => {
    const p = playerRef.current;
    if (!p || !readyRef.current) return;
    const { volume, muted, rate } = latest.current;
    p.setVolume(volume);
    if (muted) p.mute();
    else p.unMute();
    p.setPlaybackRate(rate);
  };

  useImperativeHandle(ref, () => ({
    getCurrentTime: () => (readyRef.current ? playerRef.current?.getCurrentTime() ?? 0 : 0),
    getDuration: () => (readyRef.current ? playerRef.current?.getDuration() ?? 0 : 0),
    seekTo: (s: number) => {
      if (readyRef.current) playerRef.current?.seekTo(s, true);
    }
  }));

  // Create the player (again when the no-cookie setting changes).
  useEffect(() => {
    let cancelled = false;
    const host = hostRef.current;
    if (!host) return;
    loadYouTubeApi()
      .then((YT) => {
        if (cancelled) return;
        const target = document.createElement('div');
        host.appendChild(target);
        const first = latest.current;
        loadedIdRef.current = first.videoId;
        playerRef.current = new YT.Player(target, {
          host: first.noCookie ? 'https://www.youtube-nocookie.com' : 'https://www.youtube.com',
          width: '100%',
          height: '100%',
          videoId: first.videoId,
          playerVars: {
            autoplay: first.autoplay ? 1 : 0,
            rel: 0,
            modestbranding: 1,
            iv_load_policy: 3,
            controls: 1,
            playsinline: 1,
            origin: window.location.origin
          },
          events: {
            onReady: () => {
              readyRef.current = true;
              applyAudio();
              latest.current.onApiStatus?.(true);
            },
            onStateChange: (e: { data: number }) => {
              const p = playerRef.current;
              if (!p) return;
              // YouTube can reset the speed when a new video starts.
              if (e.data === YT_PLAYING) applyAudio();
              if (e.data === YT_ENDED) {
                const { abLoop, loop, onEnded } = latest.current;
                if (abLoop) {
                  p.seekTo(abLoop.a, true);
                  p.playVideo();
                } else if (loop) {
                  p.seekTo(0, true);
                  p.playVideo();
                } else {
                  onEnded();
                }
              }
            }
          }
        });
      })
      .catch(() => {
        if (cancelled) return;
        setApiFailed(true);
        latest.current.onApiStatus?.(false);
      });

    return () => {
      cancelled = true;
      readyRef.current = false;
      try {
        playerRef.current?.destroy();
      } catch {
        // already gone
      }
      playerRef.current = null;
      host.innerHTML = '';
    };
  }, [props.noCookie, apiFailed]);

  // Switch videos without rebuilding the player.
  useEffect(() => {
    const p = playerRef.current;
    if (!p || !readyRef.current || loadedIdRef.current === props.videoId) return;
    loadedIdRef.current = props.videoId;
    if (props.autoplay) p.loadVideoById({ videoId: props.videoId });
    else p.cueVideoById({ videoId: props.videoId });
  }, [props.videoId, props.autoplay]);

  useEffect(applyAudio, [props.volume, props.muted, props.rate]);

  // A–B loop: jump back to A whenever playback passes B.
  useEffect(() => {
    if (!props.abLoop) return;
    const { a, b } = props.abLoop;
    const timer = setInterval(() => {
      const p = playerRef.current;
      if (!p || !readyRef.current) return;
      if (p.getCurrentTime() >= b) p.seekTo(a, true);
    }, 150);
    return () => clearInterval(timer);
  }, [props.abLoop]);

  if (apiFailed) {
    const base = props.noCookie ? 'https://www.youtube-nocookie.com' : 'https://www.youtube.com';
    const params = new URLSearchParams({
      autoplay: props.autoplay ? '1' : '0',
      rel: '0',
      modestbranding: '1',
      iv_load_policy: '3',
      controls: '1',
      playsinline: '1'
    });
    if (props.loop) {
      params.set('loop', '1');
      params.set('playlist', props.videoId);
    }
    return (
      <iframe
        key={`${props.videoId}-${props.noCookie}-${props.loop}`}
        src={`${base}/embed/${props.videoId}?${params.toString()}`}
        title={props.title}
        className="w-full h-full"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
      />
    );
  }

  return <div ref={hostRef} className="w-full h-full [&>iframe]:w-full [&>iframe]:h-full" title={props.title} />;
});

YouTubePlayerPane.displayName = 'YouTubePlayerPane';
