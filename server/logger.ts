import { config, type LogLevel } from './config.js';

const RANK: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

function emit(level: LogLevel, message: string, meta?: Record<string, unknown>): void {
  if (RANK[level] < config.logLevelRank) return;

  const entry: Record<string, unknown> = {
    ts: new Date().toISOString(),
    level,
    msg: message,
    ...(meta ? meta : {}),
  };

  if (config.isProduction) {
    const line = JSON.stringify(entry);
    if (level === 'error') {
      console.error(line);
    } else if (level === 'warn') {
      console.warn(line);
    } else {
      console.log(line);
    }
    return;
  }

  const prefix = `[${entry.ts}] [${level.toUpperCase()}]`;
  const suffix = meta ? ` ${JSON.stringify(meta)}` : '';
  if (level === 'error') {
    console.error(`${prefix} ${message}${suffix}`);
  } else if (level === 'warn') {
    console.warn(`${prefix} ${message}${suffix}`);
  } else {
    console.log(`${prefix} ${message}${suffix}`);
  }
}

export const logger = {
  debug: (message: string, meta?: Record<string, unknown>) => emit('debug', message, meta),
  info: (message: string, meta?: Record<string, unknown>) => emit('info', message, meta),
  warn: (message: string, meta?: Record<string, unknown>) => emit('warn', message, meta),
  error: (message: string, meta?: Record<string, unknown>) => emit('error', message, meta),
};
