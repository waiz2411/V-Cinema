import crypto from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import {
  bufferingSchema,
  clockPingSchema,
  compareMovies,
  countdownReplaySchema,
  movieSelectSchema,
  PARTICIPANT_NAMES,
  playbackCommandSchema,
  quickMessageSchema,
  reactionSchema,
  readyToggleSchema,
  socketAuthSchema,
  SYNC_HEARTBEAT_MS,
  type PlaybackEventPayload,
  type Role,
  type SyncHeartbeatPayload,
} from '../shared/protocol.js';
import { logger } from './logger.js';
import type { InternalRoom, RoomManager } from './roomManager.js';

interface SocketSessionData {
  roomCode: string;
  role: Role;
  name: string;
}

const MAX_EVENTS_PER_WINDOW = 40;
const RATE_WINDOW_MS = 5000;

function makeRateLimiter() {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return {
    allow(socketId: string): boolean {
      const now = Date.now();
      const entry = hits.get(socketId);
      if (!entry || now >= entry.resetAt) {
        hits.set(socketId, { count: 1, resetAt: now + RATE_WINDOW_MS });
        return true;
      }
      entry.count += 1;
      return entry.count <= MAX_EVENTS_PER_WINDOW;
    },
    clear(socketId: string): void {
      hits.delete(socketId);
    },
  };
}

function emitRoomStateToMembers(io: Server, roomManager: RoomManager, room: InternalRoom): void {
  if (room.host.socketId) {
    io.to(room.host.socketId).emit('room:state', roomManager.toPublicState(room, 'host'));
  }
  if (room.guest?.socketId) {
    io.to(room.guest.socketId).emit('room:state', roomManager.toPublicState(room, 'guest'));
  }
}

export function registerSocketHandlers(io: Server, roomManager: RoomManager): () => void {
  const rateLimiter = makeRateLimiter();

  // Authenticate every Socket.IO connection before it enters handlers
  io.use((socket, next) => {
    const parsed = socketAuthSchema.safeParse(socket.handshake.auth);
    if (!parsed.success) {
      return next(new Error('Invalid room credentials.'));
    }
    const auth = roomManager.authenticateSocket(parsed.data.roomCode, parsed.data.sessionToken);
    if (!auth) {
      return next(new Error('This room session is invalid or has expired.'));
    }
    const data: SocketSessionData = {
      roomCode: auth.room.code,
      role: auth.role,
      name: auth.participant.name,
    };
    socket.data = data;
    next();
  });

  // Periodic authoritative sync heartbeat every ~2 seconds
  const heartbeatInterval = setInterval(() => {
    const now = Date.now();
    for (const room of roomManager.getAllActiveRooms()) {
      const hasConnected = room.host.connected || (room.guest?.connected ?? false);
      if (!hasConnected) continue;

      const payload: SyncHeartbeatPayload = {
        playback: { ...room.playback },
        serverTime: now,
        bufferingRoles: roomManager.getBufferingRoles(room),
      };
      io.to(room.code).emit('sync:heartbeat', payload);
    }
  }, SYNC_HEARTBEAT_MS);
  heartbeatInterval.unref();

  io.on('connection', (socket: Socket) => {
    const session = socket.data as SocketSessionData;
    const room = roomManager.getRoom(session.roomCode);
    if (!room) {
      socket.emit('room:expired', { message: 'This cinema room has expired.' });
      socket.disconnect(true);
      return;
    }

    // Handle duplicate connection for the same participant cleanly
    const previousSocketId = roomManager.markConnected(room, session.role, socket.id);
    if (previousSocketId) {
      const prevSocket = io.sockets.sockets.get(previousSocketId);
      if (prevSocket) {
        prevSocket.emit('room:replaced', { message: 'Opened in another tab or window.' });
        prevSocket.disconnect(true);
      }
    }

    socket.join(room.code);
    logger.info('Participant connected', {
      roomCode: room.code,
      role: session.role,
      socketId: socket.id,
    });

    emitRoomStateToMembers(io, roomManager, room);

    const getAuthorizedRoom = (): InternalRoom | null => {
      const current = roomManager.getRoom(session.roomCode);
      if (!current) {
        socket.emit('room:expired', { message: 'This cinema room has expired.' });
        socket.disconnect(true);
        return null;
      }
      return current;
    };

    // NTP-style clock sync ping/pong
    socket.on('clock:ping', (payload: unknown) => {
      const parsed = clockPingSchema.safeParse(payload);
      if (!parsed.success) return;
      socket.emit('clock:pong', {
        clientSentAt: parsed.data.clientSentAt,
        clientWallAt: parsed.data.clientWallAt,
        serverTime: Date.now(),
      });
    });

    // Movie metadata selection (never video contents)
    socket.on('movie:select', (payload: unknown) => {
      if (!rateLimiter.allow(socket.id)) return;
      const parsed = movieSelectSchema.safeParse(payload);
      if (!parsed.success) {
        socket.emit('cinema:error', { message: 'Invalid movie metadata.' });
        return;
      }
      const current = getAuthorizedRoom();
      if (!current) return;

      roomManager.setMovie(current, session.role, parsed.data.movie);
      emitRoomStateToMembers(io, roomManager, current);
    });

    // Ready toggle & automatic 3...2...1...TOGETHER! countdown trigger
    socket.on('participant:ready', (payload: unknown) => {
      if (!rateLimiter.allow(socket.id)) return;
      const parsed = readyToggleSchema.safeParse(payload);
      if (!parsed.success) return;

      const current = getAuthorizedRoom();
      if (!current) return;

      const { startedCountdown } = roomManager.setReady(current, session.role, parsed.data.ready);

      if (startedCountdown) {
        const startPos = current.playback.status === 'paused' ? current.playback.position : 0;
        const playback = roomManager.startCountdown(current, session.role, startPos, false, () => {
          const live = roomManager.getRoom(session.roomCode);
          if (!live) return;
          const completePayload: PlaybackEventPayload = {
            type: 'countdown_complete',
            eventId: live.playback.lastEventId ?? crypto.randomUUID(),
            sequence: live.playback.sequence,
            actor: session.role,
            actorName: PARTICIPANT_NAMES[session.role],
            playback: { ...live.playback },
            serverTime: Date.now(),
          };
          io.to(live.code).emit('playback:event', completePayload);
          emitRoomStateToMembers(io, roomManager, live);
        });

        const startPayload: PlaybackEventPayload = {
          type: 'countdown_start',
          eventId: playback.lastEventId ?? crypto.randomUUID(),
          sequence: playback.sequence,
          actor: session.role,
          actorName: PARTICIPANT_NAMES[session.role],
          playback,
          serverTime: Date.now(),
        };
        io.to(current.code).emit('playback:event', startPayload);
      }

      emitRoomStateToMembers(io, roomManager, current);
    });

    // Replay the synchronized 3...2...1...TOGETHER! countdown anytime
    socket.on('countdown:replay', (payload: unknown) => {
      if (!rateLimiter.allow(socket.id)) return;
      const parsed = countdownReplaySchema.safeParse(payload ?? {});
      if (!parsed.success) return;

      const current = getAuthorizedRoom();
      if (!current) return;

      const comparison = compareMovies(current.host.movie, current.guest?.movie ?? null);
      if (!comparison?.matches) {
        socket.emit('cinema:error', { message: 'Both movies must match before starting the countdown.' });
        return;
      }
      if (!current.host.connected || !current.guest?.connected) {
        socket.emit('cinema:error', { message: 'Wait until both Waiz and Amsa are connected.' });
        return;
      }

      current.host.ready = true;
      current.guest.ready = true;

      const playback = roomManager.startCountdown(current, session.role, parsed.data.position, true, () => {
        const live = roomManager.getRoom(session.roomCode);
        if (!live) return;
        const completePayload: PlaybackEventPayload = {
          type: 'countdown_complete',
          eventId: live.playback.lastEventId ?? crypto.randomUUID(),
          sequence: live.playback.sequence,
          actor: session.role,
          actorName: PARTICIPANT_NAMES[session.role],
          playback: { ...live.playback },
          serverTime: Date.now(),
        };
        io.to(live.code).emit('playback:event', completePayload);
        emitRoomStateToMembers(io, roomManager, live);
      });

      const startPayload: PlaybackEventPayload = {
        type: 'countdown_start',
        eventId: playback.lastEventId ?? crypto.randomUUID(),
        sequence: playback.sequence,
        actor: session.role,
        actorName: PARTICIPANT_NAMES[session.role],
        playback,
        serverTime: Date.now(),
      };
      io.to(current.code).emit('playback:event', startPayload);
      emitRoomStateToMembers(io, roomManager, current);
    });

    // Shared playback commands: play, pause, seek, rate
    const handlePlayback = (
      type: 'play' | 'pause' | 'seek' | 'rate',
      payload: unknown,
    ) => {
      if (!rateLimiter.allow(socket.id)) return;
      const parsed = playbackCommandSchema.safeParse(payload);
      if (!parsed.success) return;

      const current = getAuthorizedRoom();
      if (!current) return;

      // Reject duplicate events
      if (!roomManager.recordEventId(current, parsed.data.eventId)) {
        return;
      }

      // Reject stale commands if client explicitly sent an older sequence than the server
      // for the same actor/state transition
      if (
        parsed.data.baseSequence !== undefined &&
        parsed.data.baseSequence < current.playback.sequence &&
        type === 'seek'
      ) {
        logger.debug('Allowing seek despite newer sequence', {
          roomCode: current.code,
          baseSequence: parsed.data.baseSequence,
          serverSequence: current.playback.sequence,
        });
      }

      let updated;
      switch (type) {
        case 'play':
          updated = roomManager.applyPlay(current, session.role, parsed.data.eventId, parsed.data.position);
          break;
        case 'pause':
          updated = roomManager.applyPause(current, session.role, parsed.data.eventId, parsed.data.position);
          break;
        case 'seek':
          updated = roomManager.applySeek(current, session.role, parsed.data.eventId, parsed.data.position);
          break;
        case 'rate':
          if (!parsed.data.playbackRate) return;
          updated = roomManager.applyRate(
            current,
            session.role,
            parsed.data.eventId,
            parsed.data.position,
            parsed.data.playbackRate,
          );
          break;
      }

      const eventPayload: PlaybackEventPayload = {
        type,
        eventId: parsed.data.eventId,
        sequence: updated.sequence,
        actor: session.role,
        actorName: PARTICIPANT_NAMES[session.role],
        playback: updated,
        serverTime: Date.now(),
      };

      io.to(current.code).emit('playback:event', eventPayload);
    };

    socket.on('playback:play', (payload: unknown) => handlePlayback('play', payload));
    socket.on('playback:pause', (payload: unknown) => handlePlayback('pause', payload));
    socket.on('playback:seek', (payload: unknown) => handlePlayback('seek', payload));
    socket.on('playback:rate', (payload: unknown) => handlePlayback('rate', payload));

    // Buffering indicator
    socket.on('playback:buffering', (payload: unknown) => {
      const parsed = bufferingSchema.safeParse(payload);
      if (!parsed.success) return;
      const current = getAuthorizedRoom();
      if (!current) return;

      roomManager.setBuffering(current, session.role, parsed.data.buffering);
      emitRoomStateToMembers(io, roomManager, current);

      // Immediately notify heartbeat so the other client skips aggressive seeks
      const hb: SyncHeartbeatPayload = {
        playback: { ...current.playback },
        serverTime: Date.now(),
        bufferingRoles: roomManager.getBufferingRoles(current),
      };
      io.to(current.code).emit('sync:heartbeat', hb);
    });

    // Floating reactions
    socket.on('reaction:send', (payload: unknown) => {
      if (!rateLimiter.allow(socket.id)) return;
      const parsed = reactionSchema.safeParse(payload);
      if (!parsed.success) return;
      const current = getAuthorizedRoom();
      if (!current) return;

      io.to(current.code).emit('reaction:receive', {
        id: crypto.randomUUID(),
        emoji: parsed.data.emoji,
        senderRole: session.role,
        senderName: PARTICIPANT_NAMES[session.role],
        sentAt: Date.now(),
      });
    });

    // Quick messages
    socket.on('message:quick', (payload: unknown) => {
      if (!rateLimiter.allow(socket.id)) return;
      const parsed = quickMessageSchema.safeParse(payload);
      if (!parsed.success) return;
      const current = getAuthorizedRoom();
      if (!current) return;

      io.to(current.code).emit('message:quick', {
        id: crypto.randomUUID(),
        text: parsed.data.text,
        senderRole: session.role,
        senderName: PARTICIPANT_NAMES[session.role],
        sentAt: Date.now(),
      });
    });

    socket.on('disconnect', (reason) => {
      rateLimiter.clear(socket.id);
      const current = roomManager.getRoom(session.roomCode);
      if (!current) return;

      const changed = roomManager.markDisconnected(current, session.role, socket.id);
      if (!changed) return;

      logger.info('Participant disconnected', {
        roomCode: current.code,
        role: session.role,
        reason,
      });

      // If someone disconnects during the countdown, cancel it cleanly and return to ready screen
      if (current.playback.status === 'countdown') {
        const cancelled = roomManager.clearCountdown(
          current,
          `${PARTICIPANT_NAMES[session.role]} disconnected.`,
        );
        const cancelPayload: PlaybackEventPayload = {
          type: 'countdown_cancel',
          eventId: cancelled.lastEventId ?? crypto.randomUUID(),
          sequence: cancelled.sequence,
          actor: session.role,
          actorName: PARTICIPANT_NAMES[session.role],
          playback: cancelled,
          serverTime: Date.now(),
          reason: `${PARTICIPANT_NAMES[session.role]} disconnected. Waiting to reconnect...`,
        };
        io.to(current.code).emit('playback:event', cancelPayload);
      }

      emitRoomStateToMembers(io, roomManager, current);
    });
  });

  return () => {
    clearInterval(heartbeatInterval);
  };
}
