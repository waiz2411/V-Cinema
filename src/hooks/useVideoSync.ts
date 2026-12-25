import { useCallback, useRef, useState } from 'react';
import {
  DRIFT_IGNORE_SEC,
  DRIFT_SEEK_THRESHOLD_SEC,
  type PlaybackEventPayload,
  type PlaybackSpeed,
  type PlaybackState,
  type Role,
  type SyncHeartbeatPayload,
} from '../../shared/protocol';

export type SyncIndicatorStatus = 'synced' | 'adjusting' | 'buffering' | 'paused';

interface UseVideoSyncOptions {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  getServerNow: () => number;
  myRole: Role;
  emitPlay: (eventId: string, position: number, baseSequence?: number) => void;
  emitPause: (eventId: string, position: number, baseSequence?: number) => void;
  emitSeek: (eventId: string, position: number, baseSequence?: number) => void;
  emitRate: (eventId: string, position: number, rate: PlaybackSpeed, baseSequence?: number) => void;
}

function makeEventId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `evt-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function computeExpectedPosition(playback: PlaybackState, serverNowMs: number): number {
  if (playback.status === 'playing') {
    const elapsedSec = Math.max(0, (serverNowMs - playback.stateUpdatedAt) / 1000);
    return playback.position + elapsedSec * playback.playbackRate;
  }
  return playback.position;
}

export function useVideoSync({
  videoRef,
  getServerNow,
  myRole,
  emitPlay,
  emitPause,
  emitSeek,
  emitRate,
}: UseVideoSyncOptions) {
  const [syncStatus, setSyncStatus] = useState<SyncIndicatorStatus>('paused');
  const [driftMs, setDriftMs] = useState<number>(0);
  const [playbackRate, setPlaybackRate] = useState<PlaybackSpeed>(1);
  const [bufferingRoles, setBufferingRoles] = useState<Role[]>([]);
  const [lastActorToast, setLastActorToast] = useState<string | null>(null);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);

  const isApplyingRemoteRef = useRef(false);
  const applyLockTimerRef = useRef<number | null>(null);
  const lastSequenceRef = useRef(0);
  const sentEventIdsRef = useRef(new Set<string>());
  const targetRateRef = useRef<PlaybackSpeed>(1);
  const correctingRateRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setLastActorToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setLastActorToast(null), 2600);
  }, []);

  const acquireRemoteLock = useCallback((durationMs = 380) => {
    isApplyingRemoteRef.current = true;
    if (applyLockTimerRef.current) window.clearTimeout(applyLockTimerRef.current);
    applyLockTimerRef.current = window.setTimeout(() => {
      isApplyingRemoteRef.current = false;
    }, durationMs);
  }, []);

  const attemptPlay = useCallback(async (video: HTMLVideoElement) => {
    try {
      await video.play();
      setAutoplayBlocked(false);
    } catch {
      // Browser autoplay restriction (usually before user gesture)
      setAutoplayBlocked(true);
    }
  }, []);

  const clampPosition = useCallback((video: HTMLVideoElement, position: number): number => {
    if (Number.isFinite(video.duration) && video.duration > 0) {
      return Math.max(0, Math.min(video.duration, position));
    }
    return Math.max(0, position);
  }, []);

  const handlePlaybackEvent = useCallback(
    (payload: PlaybackEventPayload) => {
      // Ignore stale events
      if (payload.sequence < lastSequenceRef.current) return;
      lastSequenceRef.current = payload.sequence;

      const isSelf = sentEventIdsRef.current.has(payload.eventId) || payload.actor === myRole;
      const video = videoRef.current;

      targetRateRef.current = payload.playback.playbackRate;
      setPlaybackRate(payload.playback.playbackRate);

      if (payload.type === 'countdown_cancel') {
        correctingRateRef.current = false;
        if (video) {
          acquireRemoteLock();
          video.pause();
          video.playbackRate = payload.playback.playbackRate;
        }
        setSyncStatus('paused');
        if (payload.reason) showToast(payload.reason);
        return;
      }

      if (payload.type === 'countdown_start') {
        if (video) {
          acquireRemoteLock();
          video.pause();
          video.currentTime = clampPosition(video, payload.playback.position);
          video.playbackRate = payload.playback.playbackRate;
        }
        setSyncStatus('paused');
        return;
      }

      if (payload.type === 'countdown_complete') {
        if (video) {
          acquireRemoteLock(500);
          const expected = clampPosition(video, computeExpectedPosition(payload.playback, getServerNow()));
          if (Math.abs(video.currentTime - expected) > 0.25) {
            video.currentTime = expected;
          }
          video.playbackRate = payload.playback.playbackRate;
          void attemptPlay(video);
        }
        setSyncStatus('synced');
        return;
      }

      if (!video) return;

      // Avoid echoing back our own command when we already applied it optimistically
      if (sentEventIdsRef.current.has(payload.eventId)) {
        sentEventIdsRef.current.delete(payload.eventId);
        return;
      }

      acquireRemoteLock();
      correctingRateRef.current = false;
      video.playbackRate = payload.playback.playbackRate;

      const expected = clampPosition(video, computeExpectedPosition(payload.playback, getServerNow()));

      switch (payload.type) {
        case 'play': {
          if (Math.abs(video.currentTime - expected) > DRIFT_IGNORE_SEC) {
            video.currentTime = expected;
          }
          void attemptPlay(video);
          setSyncStatus('synced');
          if (!isSelf) showToast(`${payload.actorName} pressed Play`);
          break;
        }
        case 'pause': {
          video.pause();
          if (Math.abs(video.currentTime - payload.playback.position) > 0.2) {
            video.currentTime = clampPosition(video, payload.playback.position);
          }
          setSyncStatus('paused');
          if (!isSelf) showToast(`${payload.actorName} paused`);
          break;
        }
        case 'seek': {
          video.currentTime = expected;
          setDriftMs(0);
          if (!isSelf) showToast(`${payload.actorName} skipped`);
          break;
        }
        case 'rate': {
          if (Math.abs(video.currentTime - expected) > 0.4) {
            video.currentTime = expected;
          }
          if (!isSelf) showToast(`${payload.actorName} set speed to ${payload.playback.playbackRate}×`);
          break;
        }
      }
    },
    [acquireRemoteLock, attemptPlay, clampPosition, getServerNow, myRole, showToast, videoRef],
  );

  const handleSyncHeartbeat = useCallback(
    (payload: SyncHeartbeatPayload) => {
      setBufferingRoles(payload.bufferingRoles);
      const video = videoRef.current;
      if (!video) return;

      // Keep local sequence synced on reconnect / late join
      if (payload.playback.sequence > lastSequenceRef.current) {
        lastSequenceRef.current = payload.playback.sequence;
      }

      targetRateRef.current = payload.playback.playbackRate;
      setPlaybackRate(payload.playback.playbackRate);

      if (payload.playback.status === 'countdown' || payload.playback.status === 'idle') {
        setSyncStatus('paused');
        return;
      }

      if (payload.bufferingRoles.length > 0) {
        setSyncStatus('buffering');
        return;
      }

      if (payload.playback.status === 'paused') {
        if (!video.paused && !isApplyingRemoteRef.current) {
          acquireRemoteLock();
          video.pause();
        }
        if (Math.abs(video.currentTime - payload.playback.position) > 0.5 && !isApplyingRemoteRef.current) {
          acquireRemoteLock();
          video.currentTime = clampPosition(video, payload.playback.position);
        }
        if (correctingRateRef.current) {
          video.playbackRate = targetRateRef.current;
          correctingRateRef.current = false;
        }
        setDriftMs(0);
        setSyncStatus('paused');
        return;
      }

      // Status is 'playing'
      if (video.paused && !isApplyingRemoteRef.current) {
        void attemptPlay(video);
      }

      const expected = clampPosition(video, computeExpectedPosition(payload.playback, getServerNow()));
      const drift = expected - video.currentTime; // positive = behind server, negative = ahead
      const absDrift = Math.abs(drift);
      setDriftMs(Math.round(drift * 1000));

      if (isApplyingRemoteRef.current) return;

      if (absDrift < DRIFT_IGNORE_SEC) {
        if (correctingRateRef.current) {
          video.playbackRate = targetRateRef.current;
          correctingRateRef.current = false;
        }
        setSyncStatus('synced');
        return;
      }

      if (absDrift <= DRIFT_SEEK_THRESHOLD_SEC) {
        // Gentle temporary playback-rate adjustment (up to ±8%)
        const factor = Math.max(-0.08, Math.min(0.08, drift * 0.14));
        video.playbackRate = Number((targetRateRef.current * (1 + factor)).toFixed(3));
        correctingRateRef.current = true;
        setSyncStatus('adjusting');
        return;
      }

      // Drift > 1s: hard seek to authoritative server position
      acquireRemoteLock();
      video.currentTime = expected;
      video.playbackRate = targetRateRef.current;
      correctingRateRef.current = false;
      setSyncStatus('adjusting');
    },
    [acquireRemoteLock, attemptPlay, clampPosition, getServerNow, videoRef],
  );

  const trackSentEvent = useCallback((eventId: string) => {
    sentEventIdsRef.current.add(eventId);
    window.setTimeout(() => sentEventIdsRef.current.delete(eventId), 10_000);
  }, []);

  const requestPlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const eventId = makeEventId();
    trackSentEvent(eventId);
    acquireRemoteLock();
    void attemptPlay(video);
    setSyncStatus('synced');
    emitPlay(eventId, video.currentTime, lastSequenceRef.current);
  }, [acquireRemoteLock, attemptPlay, emitPlay, trackSentEvent, videoRef]);

  const requestPause = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const eventId = makeEventId();
    trackSentEvent(eventId);
    acquireRemoteLock();
    video.pause();
    setSyncStatus('paused');
    emitPause(eventId, video.currentTime, lastSequenceRef.current);
  }, [acquireRemoteLock, emitPause, trackSentEvent, videoRef]);

  const requestSeek = useCallback(
    (targetSeconds: number) => {
      const video = videoRef.current;
      if (!video) return;
      const clamped = clampPosition(video, targetSeconds);
      const eventId = makeEventId();
      trackSentEvent(eventId);
      acquireRemoteLock();
      video.currentTime = clamped;
      emitSeek(eventId, clamped, lastSequenceRef.current);
    },
    [acquireRemoteLock, clampPosition, emitSeek, trackSentEvent, videoRef],
  );

  const requestRate = useCallback(
    (rate: PlaybackSpeed) => {
      const video = videoRef.current;
      if (!video) return;
      const eventId = makeEventId();
      trackSentEvent(eventId);
      acquireRemoteLock();
      targetRateRef.current = rate;
      correctingRateRef.current = false;
      video.playbackRate = rate;
      setPlaybackRate(rate);
      emitRate(eventId, video.currentTime, rate, lastSequenceRef.current);
    },
    [acquireRemoteLock, emitRate, trackSentEvent, videoRef],
  );

  const forcePlayAfterGesture = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    void attemptPlay(video);
  }, [attemptPlay, videoRef]);

  return {
    syncStatus,
    driftMs,
    playbackRate,
    bufferingRoles,
    lastActorToast,
    autoplayBlocked,
    isApplyingRemoteRef,
    handlePlaybackEvent,
    handleSyncHeartbeat,
    requestPlay,
    requestPause,
    requestSeek,
    requestRate,
    forcePlayAfterGesture,
  };
}
