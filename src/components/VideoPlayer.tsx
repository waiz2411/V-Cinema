import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Loader2,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  PLAYBACK_SPEEDS,
  PARTICIPANT_NAMES,
  type PlaybackSpeed,
  type QuickMessageBroadcastPayload,
  type Role,
} from '../../shared/protocol';
import { formatTime } from '../lib/format';
import { ReactionsLayer, type FloatingReaction } from './ReactionsLayer';

interface VideoPlayerProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  objectUrl: string;
  movieTitle: string;
  playbackRate: PlaybackSpeed;
  bufferingRoles: Role[];
  lastActorToast: string | null;
  autoplayBlocked: boolean;
  isApplyingRemoteRef: React.RefObject<boolean>;
  reactions: FloatingReaction[];
  activeQuickMessage: QuickMessageBroadcastPayload | null;
  onRequestPlay: () => void;
  onRequestPause: () => void;
  onRequestSeek: (seconds: number) => void;
  onRequestRate: (rate: PlaybackSpeed) => void;
  onBufferingChange: (buffering: boolean, position: number) => void;
  onForcePlayAfterGesture: () => void;
}

export function VideoPlayer({
  videoRef,
  objectUrl,
  movieTitle,
  playbackRate,
  bufferingRoles,
  lastActorToast,
  autoplayBlocked,
  isApplyingRemoteRef,
  reactions,
  activeQuickMessage,
  onRequestPlay,
  onRequestPause,
  onRequestSeek,
  onRequestRate,
  onBufferingChange,
  onForcePlayAfterGesture,
}: VideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const hideTimerRef = useRef<number | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [isDraggingSeek, setIsDraggingSeek] = useState(false);
  const [seekPreview, setSeekPreview] = useState(0);
  const [localError, setLocalError] = useState<string | null>(null);
  const [pipSupported, setPipSupported] = useState(false);

  useEffect(() => {
    setPipSupported(typeof document !== 'undefined' && 'pictureInPictureEnabled' in document && document.pictureInPictureEnabled);
  }, []);

  const revealControls = useCallback(() => {
    setShowControls(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      if (isPlaying && !showSpeedMenu && !isDraggingSeek) {
        setShowControls(false);
      }
    }, 3000);
  }, [isDraggingSeek, isPlaying, showSpeedMenu]);

  useEffect(() => {
    if (!isPlaying) {
      setShowControls(true);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      return;
    }
    revealControls();
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, [isPlaying, revealControls]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      onRequestPlay();
    } else {
      onRequestPause();
    }
    revealControls();
  }, [onRequestPause, onRequestPlay, revealControls, videoRef]);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !video.muted;
    video.muted = nextMuted;
    setMuted(nextMuted);
    revealControls();
  }, [revealControls, videoRef]);

  const adjustVolume = useCallback(
    (delta: number) => {
      const video = videoRef.current;
      if (!video) return;
      const next = Math.max(0, Math.min(1, Number((video.volume + delta).toFixed(2))));
      video.volume = next;
      if (next > 0 && video.muted) {
        video.muted = false;
        setMuted(false);
      }
      setVolume(next);
      revealControls();
    },
    [revealControls, videoRef],
  );

  const toggleFullscreen = useCallback(async () => {
    const container = containerRef.current;
    if (!container) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await container.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen denial
    }
  }, []);

  const togglePip = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !pipSupported) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await video.requestPictureInPicture();
      }
    } catch {
      // Ignore PiP errors
    }
  }, [pipSupported, videoRef]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target as HTMLElement | null)?.isContentEditable) {
        return;
      }

      const video = videoRef.current;
      if (!video) return;

      switch (e.code) {
        case 'Space':
          e.preventDefault();
          togglePlay();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          onRequestSeek(video.currentTime - 10);
          revealControls();
          break;
        case 'ArrowRight':
          e.preventDefault();
          onRequestSeek(video.currentTime + 10);
          revealControls();
          break;
        case 'ArrowUp':
          e.preventDefault();
          adjustVolume(0.1);
          break;
        case 'ArrowDown':
          e.preventDefault();
          adjustVolume(-0.1);
          break;
        case 'KeyF':
          e.preventDefault();
          void toggleFullscreen();
          break;
        case 'KeyM':
          e.preventDefault();
          toggleMute();
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [adjustVolume, onRequestSeek, revealControls, toggleFullscreen, toggleMute, togglePlay, videoRef]);

  const displayedTime = isDraggingSeek ? seekPreview : currentTime;
  const progressPct = duration > 0 ? Math.min(100, (displayedTime / duration) * 100) : 0;
  const bufferedPct = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0;

  return (
    <div
      ref={containerRef}
      onMouseMove={revealControls}
      onMouseLeave={() => isPlaying && !showSpeedMenu && setShowControls(false)}
      className={`group relative aspect-video w-full overflow-hidden rounded-3xl border border-white/10 bg-black shadow-2xl shadow-black/70 ${
        !showControls && isPlaying ? 'cursor-none' : ''
      }`}
    >
      <video
        ref={videoRef}
        src={objectUrl}
        playsInline
        preload="auto"
        onClick={togglePlay}
        onDoubleClick={() => void toggleFullscreen()}
        onLoadedMetadata={(e) => {
          const v = e.currentTarget;
          setDuration(v.duration || 0);
          setLocalError(null);
        }}
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          if (!isDraggingSeek) setCurrentTime(v.currentTime);
          if (v.buffered.length > 0) {
            setBufferedEnd(v.buffered.end(v.buffered.length - 1));
          }
        }}
        onPlay={() => {
          setIsPlaying(true);
          if (!isApplyingRemoteRef.current) {
            onRequestPlay();
          }
        }}
        onPause={() => {
          setIsPlaying(false);
          if (!isApplyingRemoteRef.current) {
            onRequestPause();
          }
        }}
        onWaiting={(e) => {
          onBufferingChange(true, e.currentTarget.currentTime);
        }}
        onPlaying={(e) => {
          setIsPlaying(true);
          onBufferingChange(false, e.currentTarget.currentTime);
        }}
        onCanPlay={(e) => {
          onBufferingChange(false, e.currentTarget.currentTime);
        }}
        onVolumeChange={(e) => {
          setVolume(e.currentTarget.volume);
          setMuted(e.currentTarget.muted);
        }}
        onError={() => {
          setLocalError('This video encoding cannot be played in your browser. Try converting it to MP4 (H.264 + AAC).');
        }}
        className="h-full w-full object-contain"
      />

      {/* Reactions & Quick Messages Layer */}
      <ReactionsLayer reactions={reactions} activeMessage={activeQuickMessage} />

      {/* Actor Action Toast */}
      {lastActorToast && (
        <div className="pointer-events-none absolute left-4 top-4 z-20 rounded-full border border-white/15 bg-black/65 px-3.5 py-1.5 text-xs font-medium text-white/95 backdrop-blur-md">
          {lastActorToast}
        </div>
      )}

      {/* Buffering Indicator */}
      {bufferingRoles.length > 0 && !localError && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/35 backdrop-blur-[2px]">
          <div className="flex items-center gap-2.5 rounded-full border border-white/15 bg-[#141421]/90 px-4 py-2 text-sm text-white shadow-lg">
            <Loader2 className="h-4 w-4 animate-spin text-[#A78BFA]" />
            <span>
              {bufferingRoles.map((r) => PARTICIPANT_NAMES[r]).join(' & ')} buffering...
            </span>
          </div>
        </div>
      )}

      {/* Autoplay Prompt */}
      {autoplayBlocked && !localError && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <button
            type="button"
            onClick={onForcePlayAfterGesture}
            className="cinema-btn-primary inline-flex cursor-pointer items-center gap-2.5 rounded-full px-6 py-3 text-sm font-semibold text-white"
          >
            <Play className="h-4 w-4 fill-white" />
            <span>Tap to Resume Sync</span>
          </button>
        </div>
      )}

      {/* Local video error */}
      {localError && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#09090F]/95 p-6 text-center">
          <div className="max-w-md rounded-2xl border border-rose-500/30 bg-rose-500/10 p-5 text-sm text-rose-200">
            {localError}
          </div>
        </div>
      )}

      {/* Controls Overlay */}
      <div
        className={`absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-4 pb-3.5 pt-12 transition-opacity duration-250 ${
          showControls ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        {/* Top info inside control gradient */}
        <div className="mb-2 flex items-center justify-between text-[11px] text-white/75">
          <span className="max-w-[70%] truncate font-medium">{movieTitle}</span>
          <span className="font-mono text-white/60">{playbackRate}×</span>
        </div>

        {/* Seek Bar */}
        <div className="group/seek relative mb-3 flex h-4 cursor-pointer items-center">
          <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/20 transition-all group-hover/seek:h-2">
            <div
              className="absolute inset-y-0 left-0 bg-white/25"
              style={{ width: `${bufferedPct}%` }}
            />
            <div
              className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-[#A78BFA] to-[#EC4899]"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <input
            type="range"
            min={0}
            max={duration || 100}
            step={0.1}
            value={displayedTime}
            aria-label="Seek timeline"
            onMouseDown={() => setIsDraggingSeek(true)}
            onTouchStart={() => setIsDraggingSeek(true)}
            onChange={(e) => {
              const val = Number(e.target.value);
              setSeekPreview(val);
              setCurrentTime(val);
            }}
            onMouseUp={(e) => {
              setIsDraggingSeek(false);
              onRequestSeek(Number((e.target as HTMLInputElement).value));
            }}
            onTouchEnd={(e) => {
              setIsDraggingSeek(false);
              onRequestSeek(Number((e.target as HTMLInputElement).value));
            }}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </div>

        {/* Control Buttons */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={togglePlay}
              className="cursor-pointer rounded-xl p-2 text-white transition-colors hover:bg-white/15"
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? <Pause className="h-5 w-5 fill-white" /> : <Play className="h-5 w-5 fill-white" />}
            </button>

            <button
              type="button"
              onClick={() => onRequestSeek(currentTime - 10)}
              className="cursor-pointer rounded-xl p-2 text-white/85 transition-colors hover:bg-white/15 hover:text-white"
              title="Rewind 10s (←)"
              aria-label="Rewind 10 seconds"
            >
              <RotateCcw className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => onRequestSeek(currentTime + 10)}
              className="cursor-pointer rounded-xl p-2 text-white/85 transition-colors hover:bg-white/15 hover:text-white"
              title="Forward 10s (→)"
              aria-label="Forward 10 seconds"
            >
              <RotateCw className="h-4 w-4" />
            </button>

            {/* Independent Volume Control */}
            <div className="group/vol flex items-center gap-1">
              <button
                type="button"
                onClick={toggleMute}
                className="cursor-pointer rounded-xl p-2 text-white/85 transition-colors hover:bg-white/15 hover:text-white"
                title="Mute (M)"
                aria-label={muted ? 'Unmute' : 'Mute'}
              >
                {muted || volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                aria-label="Local volume"
                onChange={(e) => {
                  const v = videoRef.current;
                  if (!v) return;
                  const val = Number(e.target.value);
                  v.volume = val;
                  v.muted = val === 0;
                  setVolume(val);
                  setMuted(val === 0);
                }}
                className="hidden h-1 w-16 cursor-pointer accent-[#A78BFA] sm:block"
              />
            </div>

            <span className="ml-1 font-mono text-xs text-white/85 tabular-nums">
              {formatTime(displayedTime)} <span className="text-white/40">/</span> {formatTime(duration)}
            </span>
          </div>

          <div className="flex items-center gap-1">
            {/* Speed Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowSpeedMenu((prev) => !prev)}
                className="cursor-pointer rounded-xl px-2.5 py-1.5 text-xs font-medium text-white/90 transition-colors hover:bg-white/15"
              >
                {playbackRate}×
              </button>
              {showSpeedMenu && (
                <div className="absolute bottom-10 right-0 z-30 min-w-[92px] rounded-2xl border border-white/10 bg-[#141421]/95 p-1.5 shadow-2xl backdrop-blur-lg">
                  {PLAYBACK_SPEEDS.map((speed) => (
                    <button
                      key={speed}
                      type="button"
                      onClick={() => {
                        onRequestRate(speed);
                        setShowSpeedMenu(false);
                      }}
                      className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-1.5 text-xs transition-colors ${
                        speed === playbackRate
                          ? 'bg-[#A78BFA]/25 font-semibold text-white'
                          : 'text-[#A1A1AA] hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <span>{speed}×</span>
                      {speed === playbackRate && <span className="h-1.5 w-1.5 rounded-full bg-[#EC4899]" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Picture-in-Picture */}
            {pipSupported && (
              <button
                type="button"
                onClick={() => void togglePip()}
                className="cursor-pointer rounded-xl p-2 text-white/85 transition-colors hover:bg-white/15 hover:text-white"
                title="Picture in Picture"
                aria-label="Picture in Picture"
              >
                <PictureInPicture2 className="h-4 w-4" />
              </button>
            )}

            {/* Fullscreen */}
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              className="cursor-pointer rounded-xl p-2 text-white/85 transition-colors hover:bg-white/15 hover:text-white"
              title="Fullscreen (F)"
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            >
              {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
