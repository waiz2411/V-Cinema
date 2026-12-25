import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type {
  MovieMetadata,
  PlaybackEventPayload,
  PlaybackSpeed,
  PublicRoomState,
  QuickMessage,
  QuickMessageBroadcastPayload,
  ReactionBroadcastPayload,
  ReactionEmoji,
  SyncHeartbeatPayload,
} from '../../shared/protocol';

interface ClockSample {
  rtt: number;
  offset: number;
}

export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'expired' | 'replaced';

interface UseCinemaSocketOptions {
  roomCode: string;
  sessionToken: string | null;
  onPlaybackEvent?: (payload: PlaybackEventPayload) => void;
  onSyncHeartbeat?: (payload: SyncHeartbeatPayload) => void;
  onReaction?: (payload: ReactionBroadcastPayload) => void;
  onQuickMessage?: (payload: QuickMessageBroadcastPayload) => void;
}

export function useCinemaSocket({
  roomCode,
  sessionToken,
  onPlaybackEvent,
  onSyncHeartbeat,
  onReaction,
  onQuickMessage,
}: UseCinemaSocketOptions) {
  const [roomState, setRoomState] = useState<PublicRoomState | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('connecting');
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [lastRttMs, setLastRttMs] = useState<number | null>(null);
  const [socketError, setSocketError] = useState<string | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const clockOffsetRef = useRef(0);
  const samplesRef = useRef<ClockSample[]>([]);

  const playbackEventCb = useRef(onPlaybackEvent);
  const heartbeatCb = useRef(onSyncHeartbeat);
  const reactionCb = useRef(onReaction);
  const quickMsgCb = useRef(onQuickMessage);

  playbackEventCb.current = onPlaybackEvent;
  heartbeatCb.current = onSyncHeartbeat;
  reactionCb.current = onReaction;
  quickMsgCb.current = onQuickMessage;

  const getServerNow = useCallback(() => Date.now() + clockOffsetRef.current, []);

  useEffect(() => {
    if (!sessionToken) return;

    setConnectionStatus('connecting');
    setSocketError(null);

    const socket = io({
      auth: { roomCode, sessionToken },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 800,
      reconnectionDelayMax: 5000,
      timeout: 10000,
    });

    socketRef.current = socket;

    const sendClockPing = () => {
      if (!socket.connected) return;
      socket.emit('clock:ping', {
        clientSentAt: performance.now(),
        clientWallAt: Date.now(),
      });
    };

    const runInitialClockSync = () => {
      samplesRef.current = [];
      // Take 4 quick samples spaced slightly apart for accurate initial offset
      sendClockPing();
      window.setTimeout(sendClockPing, 180);
      window.setTimeout(sendClockPing, 420);
      window.setTimeout(sendClockPing, 750);
    };

    socket.on('connect', () => {
      setConnectionStatus('connected');
      setSocketError(null);
      runInitialClockSync();
    });

    socket.on('reconnect_attempt', () => {
      setConnectionStatus('reconnecting');
    });

    socket.on('disconnect', () => {
      setConnectionStatus((prev) => (prev === 'expired' || prev === 'replaced' ? prev : 'reconnecting'));
    });

    socket.on('connect_error', (err) => {
      setSocketError(err.message || 'Could not connect to cinema room.');
      setConnectionStatus((prev) => (prev === 'expired' || prev === 'replaced' ? prev : 'reconnecting'));
    });

    socket.on('clock:pong', (data: { clientSentAt: number; clientWallAt: number; serverTime: number }) => {
      const rtt = Math.max(0, performance.now() - data.clientSentAt);
      const estimatedOffset = data.serverTime - (data.clientWallAt + rtt / 2);

      const nextSamples = [...samplesRef.current, { rtt, offset: estimatedOffset }].slice(-10);
      samplesRef.current = nextSamples;

      // Use median offset of the lowest-RTT half for jitter resistance
      const sortedByRtt = [...nextSamples].sort((a, b) => a.rtt - b.rtt);
      const bestHalf = sortedByRtt.slice(0, Math.max(1, Math.ceil(sortedByRtt.length / 2)));
      const sortedOffsets = bestHalf.map((s) => s.offset).sort((a, b) => a - b);
      const medianOffset = sortedOffsets[Math.floor(sortedOffsets.length / 2)];

      clockOffsetRef.current = medianOffset;
      setClockOffsetMs(Math.round(medianOffset));
      setLastRttMs(Math.round(rtt));
    });

    socket.on('room:state', (state: PublicRoomState) => {
      setRoomState(state);
    });

    socket.on('room:expired', (payload: { message?: string }) => {
      setConnectionStatus('expired');
      setSocketError(payload?.message ?? 'This cinema room has expired.');
    });

    socket.on('room:replaced', (payload: { message?: string }) => {
      setConnectionStatus('replaced');
      setSocketError(payload?.message ?? 'This room was opened in another tab.');
    });

    socket.on('cinema:error', (payload: { message?: string }) => {
      if (payload?.message) setSocketError(payload.message);
    });

    socket.on('playback:event', (payload: PlaybackEventPayload) => {
      playbackEventCb.current?.(payload);
    });

    socket.on('sync:heartbeat', (payload: SyncHeartbeatPayload) => {
      heartbeatCb.current?.(payload);
    });

    socket.on('reaction:receive', (payload: ReactionBroadcastPayload) => {
      reactionCb.current?.(payload);
    });

    socket.on('message:quick', (payload: QuickMessageBroadcastPayload) => {
      quickMsgCb.current?.(payload);
    });

    const clockInterval = window.setInterval(sendClockPing, 30_000);

    return () => {
      window.clearInterval(clockInterval);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [roomCode, sessionToken]);

  const emitMovieSelect = useCallback((movie: MovieMetadata | null) => {
    socketRef.current?.emit('movie:select', { movie });
  }, []);

  const emitReady = useCallback((ready: boolean) => {
    socketRef.current?.emit('participant:ready', { ready });
  }, []);

  const emitReplayCountdown = useCallback((position = 0) => {
    socketRef.current?.emit('countdown:replay', { position });
  }, []);

  const emitPlay = useCallback((eventId: string, position: number, baseSequence?: number) => {
    socketRef.current?.emit('playback:play', { eventId, position, baseSequence });
  }, []);

  const emitPause = useCallback((eventId: string, position: number, baseSequence?: number) => {
    socketRef.current?.emit('playback:pause', { eventId, position, baseSequence });
  }, []);

  const emitSeek = useCallback((eventId: string, position: number, baseSequence?: number) => {
    socketRef.current?.emit('playback:seek', { eventId, position, baseSequence });
  }, []);

  const emitRate = useCallback(
    (eventId: string, position: number, playbackRate: PlaybackSpeed, baseSequence?: number) => {
      socketRef.current?.emit('playback:rate', { eventId, position, playbackRate, baseSequence });
    },
    [],
  );

  const emitBuffering = useCallback((buffering: boolean, position: number) => {
    socketRef.current?.emit('playback:buffering', { buffering, position });
  }, []);

  const emitReaction = useCallback((emoji: ReactionEmoji) => {
    socketRef.current?.emit('reaction:send', { emoji });
  }, []);

  const emitQuickMessage = useCallback((text: QuickMessage) => {
    socketRef.current?.emit('message:quick', { text });
  }, []);

  const clearSocketError = useCallback(() => setSocketError(null), []);

  return {
    roomState,
    connectionStatus,
    clockOffsetMs,
    lastRttMs,
    socketError,
    clearSocketError,
    getServerNow,
    emitMovieSelect,
    emitReady,
    emitReplayCountdown,
    emitPlay,
    emitPause,
    emitSeek,
    emitRate,
    emitBuffering,
    emitReaction,
    emitQuickMessage,
  };
}
