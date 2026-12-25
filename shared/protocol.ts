import { z } from 'zod';

export type Role = 'host' | 'guest';

export const PARTICIPANT_NAMES: Record<Role, string> = {
  host: 'Waiz',
  guest: 'Amsa',
};

export const PLAYBACK_SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
export type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number];

export const REACTION_EMOJIS = ['❤️', '😂', '😭', '😮', '🔥'] as const;
export type ReactionEmoji = (typeof REACTION_EMOJIS)[number];

export const QUICK_MESSAGES = [
  'Wait for me!',
  "I'm ready!",
  'Pause a second.',
  "Let's continue.",
  'That was funny!',
  'Rewind that!',
] as const;
export type QuickMessage = (typeof QUICK_MESSAGES)[number];

export const COUNTDOWN_LEAD_MS = 5200; // "Tonight, it's movie time." + 3, 2, 1, TOGETHER!
export const SYNC_HEARTBEAT_MS = 2000;
export const DRIFT_IGNORE_SEC = 0.3;
export const DRIFT_SEEK_THRESHOLD_SEC = 1.0;

export const roomCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{6}$/, 'Room code must be 6 letters or numbers');

export const movieMetadataSchema = z.object({
  name: z.string().min(1).max(500),
  size: z.number().int().nonnegative().max(100 * 1024 * 1024 * 1024),
  duration: z.number().finite().positive().max(24 * 3600),
  sha256: z.string().regex(/^[a-f0-9]{64}$/i, 'Invalid SHA-256 fingerprint'),
  hashMode: z.enum(['full', 'sampled', 'url']),
  sourceType: z.enum(['local', 'url']).default('local'),
  streamUrl: z
    .string()
    .url()
    .max(2048)
    .refine((u) => {
      try {
        const protocol = new URL(u).protocol;
        return protocol === 'https:' || protocol === 'http:';
      } catch {
        return false;
      }
    }, 'Stream URL must use https:// or http://')
    .optional(),
  mimeType: z.string().max(120).default('video/mp4'),
  videoWidth: z.number().int().nonnegative().max(16384).optional(),
  videoHeight: z.number().int().nonnegative().max(16384).optional(),
});

export type MovieMetadata = z.infer<typeof movieMetadataSchema>;

export interface MovieComparisonResult {
  matches: boolean;
  nameMatches: boolean;
  sizeMatches: boolean;
  durationMatches: boolean;
  hashMatches: boolean;
  hashModeMatches: boolean;
}

export function compareMovies(
  a: MovieMetadata | null,
  b: MovieMetadata | null,
): MovieComparisonResult | null {
  if (!a || !b) return null;

  // Both using a Cloud URL stream (e.g., Cloudflare R2)
  if (a.sourceType === 'url' && b.sourceType === 'url') {
    const urlMatches =
      Boolean(a.streamUrl && b.streamUrl) &&
      a.streamUrl!.trim() === b.streamUrl!.trim();
    const durationMatches = Math.abs(a.duration - b.duration) <= 1.0;
    return {
      matches: urlMatches && durationMatches,
      nameMatches: a.name === b.name,
      sizeMatches: true,
      durationMatches,
      hashMatches: urlMatches,
      hashModeMatches: true,
    };
  }

  // Mismatched source types (one local, one cloud URL)
  if (a.sourceType !== b.sourceType) {
    return {
      matches: false,
      nameMatches: a.name === b.name,
      sizeMatches: false,
      durationMatches: Math.abs(a.duration - b.duration) <= 0.5,
      hashMatches: false,
      hashModeMatches: false,
    };
  }

  // Both using local files
  const nameMatches = a.name === b.name;
  const sizeMatches = a.size === b.size;
  const durationMatches = Math.abs(a.duration - b.duration) <= 0.5;
  const hashModeMatches = a.hashMode === b.hashMode;
  const hashMatches = a.sha256.toLowerCase() === b.sha256.toLowerCase();
  return {
    matches: nameMatches && sizeMatches && durationMatches && hashMatches && hashModeMatches,
    nameMatches,
    sizeMatches,
    durationMatches,
    hashMatches,
    hashModeMatches,
  };
}

export interface ParticipantState {
  role: Role;
  name: string;
  connected: boolean;
  ready: boolean;
  buffering: boolean;
  movie: MovieMetadata | null;
  lastSeenAt: number;
}

export type PlaybackStatus = 'idle' | 'countdown' | 'playing' | 'paused';

export interface PlaybackState {
  status: PlaybackStatus;
  position: number;
  playbackRate: PlaybackSpeed;
  stateUpdatedAt: number;
  countdownStartAt: number | null;
  countdownReplay: boolean;
  sequence: number;
  lastEventId: string | null;
  lastActor: Role | null;
}

export interface PublicRoomState {
  code: string;
  createdAt: number;
  lastActivityAt: number;
  expiresAt: number;
  inviteToken?: string;
  participants: {
    host: ParticipantState;
    guest: ParticipantState | null;
  };
  movieComparison: MovieComparisonResult | null;
  playback: PlaybackState;
  serverTime: number;
}

// REST API payloads
export const joinRoomRequestSchema = z.object({
  inviteToken: z.string().min(8).max(128).optional(),
  sessionToken: z.string().min(16).max(128).optional(),
});

export interface CreateRoomResponse {
  code: string;
  inviteToken: string;
  invitePath: string;
  role: 'host';
  name: string;
  sessionToken: string;
  expiresAt: number;
}

export interface JoinRoomResponse {
  code: string;
  role: Role;
  name: string;
  sessionToken: string;
  inviteToken?: string;
  expiresAt: number;
}

// Auth schemas & responses
export const loginRequestSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please enter a valid email address'),
  password: z.string().min(1, 'Please enter your password').max(128),
});

export interface AuthUser {
  email: string;
  role: Role;
  name: string;
}

export interface LoginResponse {
  token: string;
  user: AuthUser;
}

// Socket.IO event schemas
export const socketAuthSchema = z.object({
  roomCode: roomCodeSchema,
  sessionToken: z.string().min(16).max(128),
});

export const clockPingSchema = z.object({
  clientSentAt: z.number().finite(),
  clientWallAt: z.number().finite(),
});

export const movieSelectSchema = z.object({
  movie: movieMetadataSchema.nullable(),
});

export const readyToggleSchema = z.object({
  ready: z.boolean(),
});

export const playbackCommandSchema = z.object({
  eventId: z.string().min(6).max(64),
  position: z.number().finite().min(0).max(24 * 3600),
  playbackRate: z
    .number()
    .refine((v): v is PlaybackSpeed => (PLAYBACK_SPEEDS as readonly number[]).includes(v), {
      message: 'Unsupported playback speed',
    })
    .optional(),
  baseSequence: z.number().int().nonnegative().optional(),
});

export const bufferingSchema = z.object({
  buffering: z.boolean(),
  position: z.number().finite().min(0).max(24 * 3600),
});

export const reactionSchema = z.object({
  emoji: z.enum(REACTION_EMOJIS),
});

export const quickMessageSchema = z.object({
  text: z.enum(QUICK_MESSAGES),
});

export const countdownReplaySchema = z.object({
  position: z.number().finite().min(0).max(24 * 3600).default(0),
});

export interface PlaybackEventPayload {
  type: 'play' | 'pause' | 'seek' | 'rate' | 'countdown_cancel' | 'countdown_start' | 'countdown_complete';
  eventId: string;
  sequence: number;
  actor: Role;
  actorName: string;
  playback: PlaybackState;
  serverTime: number;
  reason?: string;
}

export interface SyncHeartbeatPayload {
  playback: PlaybackState;
  serverTime: number;
  bufferingRoles: Role[];
}

export interface ReactionBroadcastPayload {
  id: string;
  emoji: ReactionEmoji;
  senderRole: Role;
  senderName: string;
  sentAt: number;
}

export interface QuickMessageBroadcastPayload {
  id: string;
  text: QuickMessage;
  senderRole: Role;
  senderName: string;
  sentAt: number;
}
