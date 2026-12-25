import crypto from 'node:crypto';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LOG_LEVELS: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
}

function parseLogLevel(value: string | undefined): LogLevel {
  if (value && value in LOG_LEVELS) {
    return value as LogLevel;
  }
  return 'info';
}

const corsOriginsRaw = process.env.CORS_ORIGINS ?? '';
const corsOrigins = corsOriginsRaw
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

export const config = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  isProduction: process.env.NODE_ENV === 'production',
  port: parsePositiveInt(process.env.PORT, 3001),
  host: '0.0.0.0',
  corsOrigins,
  roomIdleTimeoutMs: parsePositiveInt(process.env.ROOM_IDLE_TIMEOUT_MINUTES, 180) * 60 * 1000,
  roomEmptyTimeoutMs: parsePositiveInt(process.env.ROOM_EMPTY_TIMEOUT_MINUTES, 30) * 60 * 1000,
  logLevel: parseLogLevel(process.env.LOG_LEVEL),
  logLevelRank: LOG_LEVELS[parseLogLevel(process.env.LOG_LEVEL)],
  authSecret: process.env.AUTH_SECRET || crypto.randomBytes(32).toString('hex'),
  accounts: {
    host: {
      email: (process.env.WAIZ_EMAIL ?? 'waiz@gmail.com').trim().toLowerCase(),
      password: process.env.WAIZ_PASSWORD ?? 'waiz@2007',
      name: 'Waiz',
    },
    guest: {
      email: (process.env.AMSA_EMAIL ?? 'amsa@gmail.com').trim().toLowerCase(),
      password: process.env.AMSA_PASSWORD ?? 'amsa123',
      name: 'Amsa',
    },
  },
};
