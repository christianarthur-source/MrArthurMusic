import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { HardDrive, MonitorOff } from 'lucide-react';
import { getVideo } from '../../services/videoLibrary';
import type { YouTubePlayerHandle } from './YouTubePlayerPane';

/**
 * Plays a video from My Videos (stored on this device) with the same controls as the YouTube
 * player: volume, speed (pitch kept), loop, A–B section and "ended" for playlists. Needs no internet.
 */

interface Props {
  localId: string;
  title: string;
  autoplay: boolean;
  volume: number; // 0–100
  muted: boolean;
  rate: number;
  loop: boolean;
  abLoop: { a: number; b: number } | null;
  onEnded: () => void;
  /** Called when the video is not on this device or the browser cannot play it */
  onUnavailable?: (reason: 'missing' | 'unplayable') => void;
}

export const LocalVideoPane = forwardRef<YouTubePlayerHandle, Props>((props, ref) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [audioOnly, setAudioOnly] = useState(false);
  const [problem, setProblem] = useState<'missing' | 'unplayable' | null>(null);
  const latest = useRef(props);
  latest.current = props;

  useImperativeHandle(ref, () => ({
    getCurrentTime: () => videoRef.current?.currentTime ?? 0,
    getDuration: () => {
      const d = videoRef.current?.duration ?? 0;
      return Number.isFinite(d) ? d : 0;
    },
    seekTo: (s: number) => {
      if (videoRef.current) videoRef.current.currentTime = s;
    }
  }));

  useEffect(() => {
    let url: string | null = null;
    let cancelled = false;
    setProblem(null);
    setSrc(null);
    getVideo(props.localId).then((v) => {
      if (cancelled) return;
      if (!v) {
        setProblem('missing');
        latest.current.onUnavailable?.('missing');
        return;
      }
      url = URL.createObjectURL(v.blob);
      setAudioOnly(v.audioOnly);
      setSrc(url);
    });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [props.localId]);

  const applyAudio = () => {
    const v = videoRef.current;
    if (!v) return;
    v.volume = Math.max(0, Math.min(1, latest.current.volume / 100));
    v.muted = latest.current.muted;
    v.playbackRate = latest.current.rate;
    v.preservesPitch = true;
  };
  useEffect(applyAudio, [props.volume, props.muted, props.rate, src]);

  // A–B loop: jump back to A whenever playback passes B.
  useEffect(() => {
    if (!props.abLoop) return;
    const { a, b } = props.abLoop;
    const timer = setInterval(() => {
      const v = videoRef.current;
      if (v && v.currentTime >= b) v.currentTime = a;
    }, 100);
    return () => clearInterval(timer);
  }, [props.abLoop]);

  const handleEnded = () => {
    const v = videoRef.current;
    const { abLoop, loop, onEnded } = latest.current;
    if (!v) return;
    if (abLoop || loop) {
      v.currentTime = abLoop ? abLoop.a : 0;
      v.play().catch(() => {});
    } else onEnded();
  };

  if (problem) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center gap-3 text-center p-6 text-stone-300">
        <MonitorOff className="w-10 h-10 text-stone-500" />
        <p className="text-sm font-bold">
          {problem === 'missing'
            ? `"${props.title}" is saved on another computer.`
            : `This browser cannot play "${props.title}".`}
        </p>
        <p className="text-xs text-stone-400 max-w-md">
          {problem === 'missing'
            ? 'Videos from My Videos stay on the device they were added on. Add the file again here to play it.'
            : 'Open My Videos and press Convert on this video to make a copy every Chromebook can play.'}
        </p>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full">
      {src && (
        <video
          ref={videoRef}
          key={src}
          src={src}
          title={props.title}
          className="w-full h-full bg-black"
          controls
          playsInline
          autoPlay={props.autoplay}
          onLoadedMetadata={applyAudio}
          onPlay={applyAudio}
          onEnded={handleEnded}
          onError={() => {
            setProblem('unplayable');
            latest.current.onUnavailable?.('unplayable');
          }}
        />
      )}
      {audioOnly && (
        <div className="absolute inset-0 bottom-16 flex flex-col items-center justify-center gap-2 pointer-events-none text-stone-300">
          <HardDrive className="w-10 h-10 text-stone-500" />
          <p className="text-sm font-bold px-6 text-center">{props.title}</p>
          <p className="text-xs text-stone-500">Sound file from this device</p>
        </div>
      )}
    </div>
  );
});

LocalVideoPane.displayName = 'LocalVideoPane';
