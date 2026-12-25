import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Heart, Loader2, LogOut, WifiOff } from 'lucide-react';
import type {
  QuickMessageBroadcastPayload,
  ReactionBroadcastPayload,
  Role,
} from '../../shared/protocol';
import { joinRoom } from '../lib/api';
import type { MovieInspectionResult } from '../lib/fileHash';
import { clearRoomSession, loadRoomSession, saveRoomSession } from '../lib/storage';
import { useCinemaSocket } from '../hooks/useCinemaSocket';
import { useVideoSync } from '../hooks/useVideoSync';
import { BrandMark } from './BrandMark';
import { CountdownOverlay } from './CountdownOverlay';
import { MovieSelector } from './MovieSelector';
import type { FloatingReaction } from './ReactionsLayer';
import { RoomSidebar } from './RoomSidebar';
import { VideoPlayer } from './VideoPlayer';

interface RoomViewProps {
  roomCode: string;
  urlInviteToken?: string;
  onExitHome: (errorMessage?: string) => void;
}

export function RoomView({ roomCode, urlInviteToken, onExitHome }: RoomViewProps) {
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [myRole, setMyRole] = useState<Role>('guest');
  const [hostInviteToken, setHostInviteToken] = useState<string | null>(null);

  const [selectedMovie, setSelectedMovie] = useState<MovieInspectionResult | null>(null);
  const [inTheater, setInTheater] = useState(false);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const [activeQuickMessage, setActiveQuickMessage] = useState<QuickMessageBroadcastPayload | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const quickMessageTimerRef = useRef<number | null>(null);
  const selectedMovieUrlRef = useRef<string | null>(null);

  // Clean up object URL on unmount (only for local blob: URLs)
  useEffect(() => {
    return () => {
      if (selectedMovieUrlRef.current?.startsWith('blob:')) {
        URL.revokeObjectURL(selectedMovieUrlRef.current);
      }
      if (quickMessageTimerRef.current) {
        window.clearTimeout(quickMessageTimerRef.current);
      }
    };
  }, []);

  // Join or reconnect room via REST API
  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      setAuthLoading(true);
      setAuthError(null);

      const stored = loadRoomSession(roomCode);
      try {
        const res = await joinRoom(roomCode, {
          sessionToken: stored?.sessionToken,
          inviteToken: urlInviteToken ?? stored?.inviteToken,
        });

        if (cancelled) return;

        saveRoomSession({
          code: res.code,
          role: res.role,
          name: res.name,
          sessionToken: res.sessionToken,
          inviteToken: res.inviteToken ?? stored?.inviteToken ?? urlInviteToken,
        });

        setSessionToken(res.sessionToken);
        setMyRole(res.role);
        setHostInviteToken(res.inviteToken ?? stored?.inviteToken ?? null);

        // Strip ?t= from browser URL bar after joining for cleaner UX & privacy
        if (urlInviteToken && window.history?.replaceState) {
          window.history.replaceState({}, '', `/room/${res.code}`);
        }
      } catch (err) {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : 'Unable to join this room.';
        clearRoomSession(roomCode);
        setAuthError(message);
      } finally {
        if (!cancelled) setAuthLoading(false);
      }
    };

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [roomCode, urlInviteToken]);

  const handleReactionReceive = useCallback((payload: ReactionBroadcastPayload) => {
    const floating: FloatingReaction = {
      ...payload,
      leftPercent: 18 + Math.random() * 64,
    };
    setReactions((prev) => [...prev.slice(-12), floating]);
    window.setTimeout(() => {
      setReactions((prev) => prev.filter((r) => r.id !== payload.id));
    }, 2700);
  }, []);

  const handleQuickMessageReceive = useCallback((payload: QuickMessageBroadcastPayload) => {
    setActiveQuickMessage(payload);
    if (quickMessageTimerRef.current) window.clearTimeout(quickMessageTimerRef.current);
    quickMessageTimerRef.current = window.setTimeout(() => {
      setActiveQuickMessage((prev) => (prev?.id === payload.id ? null : prev));
    }, 4200);
  }, []);

  // Bridge socket events to sync engine via refs
  const playbackEventHandlerRef = useRef<((p: Parameters<ReturnType<typeof useVideoSync>['handlePlaybackEvent']>[0]) => void) | null>(null);
  const heartbeatHandlerRef = useRef<((p: Parameters<ReturnType<typeof useVideoSync>['handleSyncHeartbeat']>[0]) => void) | null>(null);

  const socket = useCinemaSocket({
    roomCode,
    sessionToken,
    onPlaybackEvent: (p) => playbackEventHandlerRef.current?.(p),
    onSyncHeartbeat: (p) => heartbeatHandlerRef.current?.(p),
    onReaction: handleReactionReceive,
    onQuickMessage: handleQuickMessageReceive,
  });

  const sync = useVideoSync({
    videoRef,
    getServerNow: socket.getServerNow,
    myRole,
    emitPlay: socket.emitPlay,
    emitPause: socket.emitPause,
    emitSeek: socket.emitSeek,
    emitRate: socket.emitRate,
  });

  playbackEventHandlerRef.current = sync.handlePlaybackEvent;
  heartbeatHandlerRef.current = sync.handleSyncHeartbeat;

  // Automatically enter theater view once countdown finishes or playback begins
  useEffect(() => {
    const status = socket.roomState?.playback.status;
    if ((status === 'playing' || status === 'countdown') && selectedMovie) {
      setInTheater(true);
    }
  }, [socket.roomState?.playback.status, selectedMovie]);

  // Re-send movie metadata on reconnect if user already picked a local movie
  useEffect(() => {
    if (socket.connectionStatus === 'connected' && selectedMovie) {
      socket.emitMovieSelect(selectedMovie.metadata);
    }
  }, [socket.connectionStatus, selectedMovie, socket.emitMovieSelect]);

  const inviteUrl = useMemo(() => {
    const token = socket.roomState?.inviteToken ?? hostInviteToken;
    if (myRole !== 'host' || !token) return null;
    return `${window.location.origin}/room/${roomCode}?t=${token}`;
  }, [hostInviteToken, myRole, roomCode, socket.roomState?.inviteToken]);

  const handleMovieSelected = useCallback(
    (result: MovieInspectionResult) => {
      if (selectedMovieUrlRef.current?.startsWith('blob:')) {
        URL.revokeObjectURL(selectedMovieUrlRef.current);
      }
      selectedMovieUrlRef.current = result.objectUrl;
      setSelectedMovie(result);
      socket.emitMovieSelect(result.metadata);
    },
    [socket],
  );

  const handleClearMovie = useCallback(() => {
    if (selectedMovieUrlRef.current?.startsWith('blob:')) {
      URL.revokeObjectURL(selectedMovieUrlRef.current);
    }
    selectedMovieUrlRef.current = null;
    setSelectedMovie(null);
    setInTheater(false);
    socket.emitMovieSelect(null);
  }, [socket]);

  if (authLoading) {
    return (
      <div className="cinema-ambient-bg flex min-h-screen flex-col items-center justify-center px-6 text-center">
        <Loader2 className="h-8 w-8 animate-spin text-[#A78BFA]" />
        <p className="mt-4 text-sm text-white/85">Opening your private cinema room...</p>
      </div>
    );
  }

  if (authError) {
    return (
      <div className="cinema-ambient-bg flex min-h-screen flex-col items-center justify-center px-6 text-center">
        <div className="cinema-card max-w-md rounded-3xl p-8">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-300">
            <WifiOff className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-xl font-semibold text-white">Couldn&apos;t enter room {roomCode}</h1>
          <p className="mt-2 text-sm leading-relaxed text-[#A1A1AA]">{authError}</p>
          <button
            type="button"
            onClick={() => onExitHome()}
            className="cinema-btn-primary mt-6 inline-flex cursor-pointer items-center gap-2 rounded-full px-6 py-2.5 text-sm font-semibold text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Our Little Cinema</span>
          </button>
        </div>
      </div>
    );
  }

  if (socket.connectionStatus === 'expired' || socket.connectionStatus === 'replaced') {
    return (
      <div className="cinema-ambient-bg flex min-h-screen flex-col items-center justify-center px-6 text-center">
        <div className="cinema-card max-w-md rounded-3xl p-8">
          <h1 className="text-xl font-semibold text-white">
            {socket.connectionStatus === 'expired' ? 'Room expired' : 'Opened in another tab'}
          </h1>
          <p className="mt-2 text-sm text-[#A1A1AA]">
            {socket.socketError ?? 'This session is no longer active.'}
          </p>
          <button
            type="button"
            onClick={() => {
              clearRoomSession(roomCode);
              onExitHome();
            }}
            className="cinema-btn-primary mt-6 inline-flex cursor-pointer items-center gap-2 rounded-full px-6 py-2.5 text-sm font-semibold text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Return Home</span>
          </button>
        </div>
      </div>
    );
  }

  const roomState = socket.roomState;
  const me = roomState
    ? myRole === 'host'
      ? roomState.participants.host
      : roomState.participants.guest
    : null;
  const partner = roomState
    ? myRole === 'host'
      ? roomState.participants.guest
      : roomState.participants.host
    : null;
  const moviesMatched = Boolean(roomState?.movieComparison?.matches);
  const showCountdown =
    roomState?.playback.status === 'countdown' && roomState.playback.countdownStartAt !== null;

  return (
    <div className="cinema-ambient-bg relative flex min-h-screen flex-col">
      {/* Synchronized 3... 2... 1... TOGETHER! Countdown */}
      {showCountdown && roomState?.playback.countdownStartAt && (
        <CountdownOverlay
          countdownStartAt={roomState.playback.countdownStartAt}
          getServerNow={socket.getServerNow}
          onFinished={() => setInTheater(true)}
        />
      )}

      {/* Room Header */}
      <header className="border-b border-white/[0.06] bg-[#09090F]/70 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => onExitHome()}
              className="cursor-pointer rounded-xl p-1.5 text-[#A1A1AA] transition-colors hover:bg-white/10 hover:text-white"
              title="Leave room view"
              aria-label="Back to home"
            >
              <LogOut className="h-4 w-4 rotate-180" />
            </button>
            <BrandMark compact />
          </div>

          <div className="hidden items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-4 py-1.5 text-xs font-medium text-white/90 sm:inline-flex">
            <span>Waiz</span>
            <Heart className="h-3.5 w-3.5 fill-[#EC4899] text-[#EC4899]" />
            <span>Amsa</span>
          </div>

          <div className="flex items-center gap-2.5 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 ${
                socket.connectionStatus === 'connected'
                  ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
                  : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  socket.connectionStatus === 'connected' ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
                }`}
              />
              {socket.connectionStatus === 'connected' ? 'Connected' : 'Reconnecting...'}
            </span>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[1fr_320px]">
        <section className="min-w-0 space-y-4">
          {socket.socketError && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
              <span>{socket.socketError}</span>
              <button
                type="button"
                onClick={socket.clearSocketError}
                className="cursor-pointer font-semibold underline"
              >
                Dismiss
              </button>
            </div>
          )}

          {!roomState || !me ? (
            <div className="cinema-card flex min-h-[380px] flex-col items-center justify-center rounded-3xl p-8 text-center">
              <Loader2 className="h-7 w-7 animate-spin text-[#A78BFA]" />
              <p className="mt-3 text-sm text-[#A1A1AA]">Connecting to room {roomCode}...</p>
            </div>
          ) : inTheater && selectedMovie ? (
            <div className="space-y-3">
              <VideoPlayer
                videoRef={videoRef}
                objectUrl={selectedMovie.objectUrl}
                movieTitle={selectedMovie.metadata.name}
                playbackRate={sync.playbackRate}
                bufferingRoles={sync.bufferingRoles}
                lastActorToast={sync.lastActorToast}
                autoplayBlocked={sync.autoplayBlocked}
                isApplyingRemoteRef={sync.isApplyingRemoteRef}
                reactions={reactions}
                activeQuickMessage={activeQuickMessage}
                onRequestPlay={sync.requestPlay}
                onRequestPause={sync.requestPause}
                onRequestSeek={sync.requestSeek}
                onRequestRate={sync.requestRate}
                onBufferingChange={socket.emitBuffering}
                onForcePlayAfterGesture={sync.forcePlayAfterGesture}
              />

              {/* Subtle keyboard shortcut legend */}
              <div className="hidden flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-[#A1A1AA]/75 sm:flex">
                <span><kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px]">Space</kbd> Play/Pause</span>
                <span><kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px]">←</kbd> <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px]">→</kbd> ±10s</span>
                <span><kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px]">↑</kbd> <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px]">↓</kbd> Volume</span>
                <span><kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px]">M</kbd> Mute</span>
                <span><kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px]">F</kbd> Fullscreen</span>
              </div>
            </div>
          ) : (
            <MovieSelector
              myRole={myRole}
              me={me}
              partner={partner}
              comparison={roomState.movieComparison}
              selectedMovie={selectedMovie}
              onMovieSelected={handleMovieSelected}
              onClearMovie={handleClearMovie}
              onToggleReady={(ready) => socket.emitReady(ready)}
            />
          )}
        </section>

        {/* Right Sidebar */}
        {roomState && (
          <RoomSidebar
            roomState={roomState}
            myRole={myRole}
            inviteUrl={inviteUrl}
            syncStatus={sync.syncStatus}
            driftMs={sync.driftMs}
            lastRttMs={socket.lastRttMs}
            moviesMatched={moviesMatched}
            onSendReaction={socket.emitReaction}
            onSendQuickMessage={socket.emitQuickMessage}
            onReplayCountdown={() => {
              const pos = videoRef.current?.currentTime ?? 0;
              socket.emitReplayCountdown(pos > 5 ? 0 : pos);
            }}
            onReplaceMovie={() => setInTheater(false)}
            showPlayerActions={Boolean(selectedMovie && inTheater)}
          />
        )}
      </main>
    </div>
  );
}
