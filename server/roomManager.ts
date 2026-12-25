import crypto from 'node:crypto';
import {
  compareMovies,
  COUNTDOWN_LEAD_MS,
  PARTICIPANT_NAMES,
  type MovieMetadata,
  type ParticipantState,
  type PlaybackSpeed,
  type PlaybackState,
  type PublicRoomState,
  type Role,
} from '../shared/protocol.js';
import { config } from './config.js';
import { logger } from './logger.js';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_CODE_LENGTH = 6;
const MAX_TRACKED_EVENTS = 120;

interface InternalParticipant extends ParticipantState {
  sessionToken: string;
  socketId: string | null;
}

export interface InternalRoom {
  code: string;
  inviteToken: string;
  createdAt: number;
  lastActivityAt: number;
  expiresAt: number;
  host: InternalParticipant;
  guest: InternalParticipant | null;
  playback: PlaybackState;
  processedEventIds: Set<string>;
  processedEventQueue: string[];
  countdownTimer: NodeJS.Timeout | null;
  emptySince: number | null;
}

export interface RoomAuthResult {
  room: InternalRoom;
  role: Role;
  participant: InternalParticipant;
}

function generateRoomCode(): string {
  const bytes = crypto.randomBytes(ROOM_CODE_LENGTH);
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
  }
  return code;
}

function generateToken(byteLength = 32): string {
  return crypto.randomBytes(byteLength).toString('hex');
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export class RoomManager {
  private readonly rooms = new Map<string, InternalRoom>();
  private cleanupInterval: NodeJS.Timeout | null = null;
  private onRoomExpired: ((code: string) => void) | null = null;

  startCleanupLoop(onRoomExpired?: (code: string) => void): void {
    this.onRoomExpired = onRoomExpired ?? null;
    if (this.cleanupInterval) return;
    this.cleanupInterval = setInterval(() => this.pruneExpiredRooms(), 60_000);
    this.cleanupInterval.unref();
  }

  stopCleanupLoop(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
    for (const room of this.rooms.values()) {
      if (room.countdownTimer) {
        clearTimeout(room.countdownTimer);
        room.countdownTimer = null;
      }
    }
  }

  getActiveRoomCount(): number {
    return this.rooms.size;
  }

  createRoom(): { room: InternalRoom; hostToken: string } {
    let code = generateRoomCode();
    let attempts = 0;
    while (this.rooms.has(code) && attempts < 20) {
      code = generateRoomCode();
      attempts += 1;
    }

    const now = Date.now();
    const hostToken = generateToken(32);
    const inviteToken = generateToken(16);

    const room: InternalRoom = {
      code,
      inviteToken,
      createdAt: now,
      lastActivityAt: now,
      expiresAt: now + config.roomIdleTimeoutMs,
      host: {
        role: 'host',
        name: PARTICIPANT_NAMES.host,
        sessionToken: hostToken,
        socketId: null,
        connected: false,
        ready: false,
        buffering: false,
        movie: null,
        lastSeenAt: now,
      },
      guest: null,
      playback: {
        status: 'idle',
        position: 0,
        playbackRate: 1,
        stateUpdatedAt: now,
        countdownStartAt: null,
        countdownReplay: false,
        sequence: 0,
        lastEventId: null,
        lastActor: null,
      },
      processedEventIds: new Set(),
      processedEventQueue: [],
      countdownTimer: null,
      emptySince: now,
    };

    this.rooms.set(code, room);
    logger.info('Room created', { roomCode: code });
    return { room, hostToken };
  }

  getRoom(code: string): InternalRoom | null {
    const normalized = code.trim().toUpperCase();
    const room = this.rooms.get(normalized);
    if (!room) return null;
    if (this.isExpired(room, Date.now())) {
      this.deleteRoom(normalized, 'expired');
      return null;
    }
    return room;
  }

  joinRoomByRole(
    code: string,
    role: Role,
  ): { ok: true; room: InternalRoom; role: Role; sessionToken: string; inviteToken?: string } | { ok: false; status: number; error: string } {
    const room = this.getRoom(code);
    if (!room) {
      return { ok: false, status: 404, error: 'This room does not exist or has expired.' };
    }

    const now = Date.now();

    if (role === 'host') {
      this.touch(room, now);
      return {
        ok: true,
        room,
        role: 'host',
        sessionToken: room.host.sessionToken,
        inviteToken: room.inviteToken,
      };
    }

    // Guest seat: create on first join, or reclaim on any subsequent join/re-entry
    if (!room.guest) {
      room.guest = {
        role: 'guest',
        name: PARTICIPANT_NAMES.guest,
        sessionToken: generateToken(32),
        socketId: null,
        connected: false,
        ready: false,
        buffering: false,
        movie: null,
        lastSeenAt: now,
      };
      logger.info('Guest joined room by code', { roomCode: room.code });
    }

    this.touch(room, now);
    return {
      ok: true,
      room,
      role: 'guest',
      sessionToken: room.guest.sessionToken,
    };
  }

  joinRoom(
    code: string,
    opts: { inviteToken?: string; sessionToken?: string },
  ): { ok: true; room: InternalRoom; role: Role; sessionToken: string; inviteToken?: string } | { ok: false; status: number; error: string } {
    const room = this.getRoom(code);
    if (!room) {
      return { ok: false, status: 404, error: 'This cinema room does not exist or has expired.' };
    }

    const now = Date.now();

    // 1. Returning participant with a valid session token
    if (opts.sessionToken) {
      if (safeEqual(opts.sessionToken, room.host.sessionToken)) {
        this.touch(room, now);
        return {
          ok: true,
          room,
          role: 'host',
          sessionToken: room.host.sessionToken,
          inviteToken: room.inviteToken,
        };
      }
      if (room.guest && safeEqual(opts.sessionToken, room.guest.sessionToken)) {
        this.touch(room, now);
        return {
          ok: true,
          room,
          role: 'guest',
          sessionToken: room.guest.sessionToken,
        };
      }
    }

    // 2. New guest joining with the unguessable invite token
    if (!opts.inviteToken || !safeEqual(opts.inviteToken, room.inviteToken)) {
      return {
        ok: false,
        status: 403,
        error: 'A valid invitation link is required to enter this private room.',
      };
    }

    // Reject a 3rd participant if guest seat is already claimed
    if (room.guest !== null) {
      return {
        ok: false,
        status: 403,
        error: 'This private room is full. Only Waiz and Amsa can join.',
      };
    }

    const guestToken = generateToken(32);
    room.guest = {
      role: 'guest',
      name: PARTICIPANT_NAMES.guest,
      sessionToken: guestToken,
      socketId: null,
      connected: false,
      ready: false,
      buffering: false,
      movie: null,
      lastSeenAt: now,
    };

    this.touch(room, now);
    logger.info('Guest claimed room seat', { roomCode: room.code });
    return {
      ok: true,
      room,
      role: 'guest',
      sessionToken: guestToken,
    };
  }

  authenticateSocket(roomCode: string, sessionToken: string): RoomAuthResult | null {
    const room = this.getRoom(roomCode);
    if (!room) return null;

    if (safeEqual(sessionToken, room.host.sessionToken)) {
      return { room, role: 'host', participant: room.host };
    }
    if (room.guest && safeEqual(sessionToken, room.guest.sessionToken)) {
      return { room, role: 'guest', participant: room.guest };
    }
    return null;
  }

  markConnected(room: InternalRoom, role: Role, socketId: string): string | null {
    const participant = role === 'host' ? room.host : room.guest;
    if (!participant) return null;

    const previousSocketId = participant.socketId && participant.socketId !== socketId ? participant.socketId : null;
    participant.socketId = socketId;
    participant.connected = true;
    participant.lastSeenAt = Date.now();
    room.emptySince = null;
    this.touch(room, Date.now());
    return previousSocketId;
  }

  markDisconnected(room: InternalRoom, role: Role, socketId: string): boolean {
    const participant = role === 'host' ? room.host : room.guest;
    if (!participant) return false;
    // Ignore stale socket disconnects after a newer socket replaced it
    if (participant.socketId !== socketId) return false;

    const now = Date.now();
    participant.connected = false;
    participant.buffering = false;
    participant.socketId = null;
    participant.lastSeenAt = now;

    if (!room.host.connected && (!room.guest || !room.guest.connected)) {
      room.emptySince = now;
    }

    this.touch(room, now);
    return true;
  }

  setMovie(room: InternalRoom, role: Role, movie: MovieMetadata | null): void {
    const participant = role === 'host' ? room.host : room.guest;
    if (!participant) return;

    participant.movie = movie;
    participant.ready = false;

    // Changing the movie resets readiness for the other participant too
    // and cancels any pending countdown.
    if (room.playback.status === 'countdown') {
      this.clearCountdown(room, 'Movie selection changed.');
    } else if (movie === null && room.playback.status === 'playing') {
      this.freezePlayback(room, this.getExpectedPosition(room));
    }

    const other = role === 'host' ? room.guest : room.host;
    if (other) {
      other.ready = false;
    }

    this.touch(room);
  }

  setReady(room: InternalRoom, role: Role, ready: boolean): { startedCountdown: boolean } {
    const participant = role === 'host' ? room.host : room.guest;
    if (!participant) return { startedCountdown: false };

    if (ready) {
      const comparison = compareMovies(room.host.movie, room.guest?.movie ?? null);
      if (!comparison || !comparison.matches) {
        return { startedCountdown: false };
      }
    }

    participant.ready = ready;
    this.touch(room);

    if (!ready && room.playback.status === 'countdown') {
      this.clearCountdown(room, `${participant.name} is getting ready.`);
      return { startedCountdown: false };
    }

    const bothReady =
      room.host.connected &&
      room.host.ready &&
      room.guest !== null &&
      room.guest.connected &&
      room.guest.ready;

    if (bothReady && room.playback.status !== 'countdown' && room.playback.status !== 'playing') {
      const comparison = compareMovies(room.host.movie, room.guest?.movie ?? null);
      if (comparison?.matches) {
        return { startedCountdown: true };
      }
    }

    return { startedCountdown: false };
  }

  startCountdown(
    room: InternalRoom,
    actor: Role,
    position: number,
    replay: boolean,
    onComplete: () => void,
  ): PlaybackState {
    if (room.countdownTimer) {
      clearTimeout(room.countdownTimer);
      room.countdownTimer = null;
    }

    const now = Date.now();
    const startAt = now + COUNTDOWN_LEAD_MS;
    const eventId = `cd-${crypto.randomBytes(6).toString('hex')}`;

    room.playback = {
      ...room.playback,
      status: 'countdown',
      position: Math.max(0, position),
      stateUpdatedAt: now,
      countdownStartAt: startAt,
      countdownReplay: replay,
      sequence: room.playback.sequence + 1,
      lastEventId: eventId,
      lastActor: actor,
    };

    room.countdownTimer = setTimeout(() => {
      room.countdownTimer = null;
      const current = this.rooms.get(room.code);
      if (!current || current.playback.status !== 'countdown') return;

      const finishNow = Date.now();
      current.playback = {
        ...current.playback,
        status: 'playing',
        position: Math.max(0, position),
        stateUpdatedAt: finishNow,
        countdownStartAt: null,
        countdownReplay: false,
        sequence: current.playback.sequence + 1,
        lastEventId: `cd-done-${crypto.randomBytes(4).toString('hex')}`,
        lastActor: actor,
      };
      this.touch(current, finishNow);
      onComplete();
    }, COUNTDOWN_LEAD_MS);

    this.touch(room, now);
    return { ...room.playback };
  }

  clearCountdown(room: InternalRoom, _reason?: string): PlaybackState {
    if (room.countdownTimer) {
      clearTimeout(room.countdownTimer);
      room.countdownTimer = null;
    }
    const now = Date.now();
    room.playback = {
      ...room.playback,
      status: room.playback.position > 0 ? 'paused' : 'idle',
      stateUpdatedAt: now,
      countdownStartAt: null,
      countdownReplay: false,
      sequence: room.playback.sequence + 1,
      lastEventId: `cd-cancel-${crypto.randomBytes(4).toString('hex')}`,
    };
    this.touch(room, now);
    return { ...room.playback };
  }

  recordEventId(room: InternalRoom, eventId: string): boolean {
    if (room.processedEventIds.has(eventId)) {
      return false; // Duplicate event
    }
    room.processedEventIds.add(eventId);
    room.processedEventQueue.push(eventId);
    while (room.processedEventQueue.length > MAX_TRACKED_EVENTS) {
      const oldest = room.processedEventQueue.shift();
      if (oldest) room.processedEventIds.delete(oldest);
    }
    return true;
  }

  applyPlay(room: InternalRoom, actor: Role, eventId: string, position: number): PlaybackState {
    if (room.countdownTimer) {
      clearTimeout(room.countdownTimer);
      room.countdownTimer = null;
    }
    const now = Date.now();
    room.playback = {
      ...room.playback,
      status: 'playing',
      position: Math.max(0, position),
      stateUpdatedAt: now,
      countdownStartAt: null,
      countdownReplay: false,
      sequence: room.playback.sequence + 1,
      lastEventId: eventId,
      lastActor: actor,
    };
    this.touch(room, now);
    return { ...room.playback };
  }

  applyPause(room: InternalRoom, actor: Role, eventId: string, position: number): PlaybackState {
    if (room.countdownTimer) {
      clearTimeout(room.countdownTimer);
      room.countdownTimer = null;
    }
    const now = Date.now();
    room.playback = {
      ...room.playback,
      status: 'paused',
      position: Math.max(0, position),
      stateUpdatedAt: now,
      countdownStartAt: null,
      countdownReplay: false,
      sequence: room.playback.sequence + 1,
      lastEventId: eventId,
      lastActor: actor,
    };
    this.touch(room, now);
    return { ...room.playback };
  }

  applySeek(room: InternalRoom, actor: Role, eventId: string, position: number): PlaybackState {
    const now = Date.now();
    room.playback = {
      ...room.playback,
      position: Math.max(0, position),
      stateUpdatedAt: now,
      sequence: room.playback.sequence + 1,
      lastEventId: eventId,
      lastActor: actor,
    };
    this.touch(room, now);
    return { ...room.playback };
  }

  applyRate(room: InternalRoom, actor: Role, eventId: string, position: number, rate: PlaybackSpeed): PlaybackState {
    const now = Date.now();
    room.playback = {
      ...room.playback,
      position: Math.max(0, position),
      playbackRate: rate,
      stateUpdatedAt: now,
      sequence: room.playback.sequence + 1,
      lastEventId: eventId,
      lastActor: actor,
    };
    this.touch(room, now);
    return { ...room.playback };
  }

  freezePlayback(room: InternalRoom, position: number): void {
    const now = Date.now();
    room.playback = {
      ...room.playback,
      status: 'paused',
      position: Math.max(0, position),
      stateUpdatedAt: now,
      sequence: room.playback.sequence + 1,
    };
  }

  setBuffering(room: InternalRoom, role: Role, buffering: boolean): void {
    const participant = role === 'host' ? room.host : room.guest;
    if (!participant) return;
    participant.buffering = buffering;
    participant.lastSeenAt = Date.now();
  }

  getBufferingRoles(room: InternalRoom): Role[] {
    const roles: Role[] = [];
    if (room.host.buffering && room.host.connected) roles.push('host');
    if (room.guest && room.guest.buffering && room.guest.connected) roles.push('guest');
    return roles;
  }

  getExpectedPosition(room: InternalRoom, atTime = Date.now()): number {
    if (room.playback.status === 'playing') {
      const elapsedSec = Math.max(0, (atTime - room.playback.stateUpdatedAt) / 1000);
      return room.playback.position + elapsedSec * room.playback.playbackRate;
    }
    return room.playback.position;
  }

  toPublicState(room: InternalRoom, viewerRole: Role): PublicRoomState {
    const sanitizeParticipant = (p: InternalParticipant): ParticipantState => ({
      role: p.role,
      name: p.name,
      connected: p.connected,
      ready: p.ready,
      buffering: p.buffering,
      movie: p.movie,
      lastSeenAt: p.lastSeenAt,
    });

    return {
      code: room.code,
      createdAt: room.createdAt,
      lastActivityAt: room.lastActivityAt,
      expiresAt: room.expiresAt,
      inviteToken: viewerRole === 'host' ? room.inviteToken : undefined,
      participants: {
        host: sanitizeParticipant(room.host),
        guest: room.guest ? sanitizeParticipant(room.guest) : null,
      },
      movieComparison: compareMovies(room.host.movie, room.guest?.movie ?? null),
      playback: { ...room.playback },
      serverTime: Date.now(),
    };
  }

  getAllActiveRooms(): InternalRoom[] {
    return Array.from(this.rooms.values());
  }

  private touch(room: InternalRoom, now = Date.now()): void {
    room.lastActivityAt = now;
    room.expiresAt = now + config.roomIdleTimeoutMs;
  }

  private isExpired(room: InternalRoom, now: number): boolean {
    if (now >= room.expiresAt) return true;
    if (room.emptySince !== null && now - room.emptySince >= config.roomEmptyTimeoutMs) return true;
    return false;
  }

  private deleteRoom(code: string, reason: string): void {
    const room = this.rooms.get(code);
    if (!room) return;
    if (room.countdownTimer) {
      clearTimeout(room.countdownTimer);
      room.countdownTimer = null;
    }
    this.rooms.delete(code);
    logger.info('Room removed', { roomCode: code, reason });
    this.onRoomExpired?.(code);
  }

  private pruneExpiredRooms(): void {
    const now = Date.now();
    for (const [code, room] of this.rooms.entries()) {
      if (this.isExpired(room, now)) {
        this.deleteRoom(code, room.emptySince !== null ? 'empty-timeout' : 'idle-timeout');
      }
    }
  }
}
