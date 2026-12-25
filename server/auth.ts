import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { AuthUser, Role } from '../shared/protocol.js';
import { config } from './config.js';

const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

interface TokenPayload extends AuthUser {
  exp: number;
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function sign(data: string): string {
  return crypto
    .createHmac('sha256', config.authSecret)
    .update(data)
    .digest('base64url');
}

export function authenticateCredentials(email: string, password: string): AuthUser | null {
  const normalizedEmail = email.trim().toLowerCase();

  if (
    safeEqual(normalizedEmail, config.accounts.host.email) &&
    safeEqual(password, config.accounts.host.password)
  ) {
    return {
      email: config.accounts.host.email,
      role: 'host',
      name: config.accounts.host.name,
    };
  }

  if (
    safeEqual(normalizedEmail, config.accounts.guest.email) &&
    safeEqual(password, config.accounts.guest.password)
  ) {
    return {
      email: config.accounts.guest.email,
      role: 'guest',
      name: config.accounts.guest.name,
    };
  }

  return null;
}

export function createAuthToken(user: AuthUser): string {
  const payload: TokenPayload = {
    ...user,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = sign(encoded);
  return `${encoded}.${signature}`;
}

export function verifyAuthToken(token: string): AuthUser | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encoded, signature] = parts;
  const expected = sign(encoded);
  if (!safeEqual(signature, expected)) return null;

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Partial<TokenPayload>;
    if (
      typeof payload.email !== 'string' ||
      (payload.role !== 'host' && payload.role !== 'guest') ||
      typeof payload.name !== 'string' ||
      typeof payload.exp !== 'number'
    ) {
      return null;
    }
    if (Date.now() > payload.exp) return null;
    return {
      email: payload.email,
      role: payload.role as Role,
      name: payload.name,
    };
  } catch {
    return null;
  }
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Please sign in first.' });
    return;
  }
  const user = verifyAuthToken(token);
  if (!user) {
    res.status(401).json({ error: 'Your session expired. Please sign in again.' });
    return;
  }
  req.user = user;
  next();
}

export function requireHost(req: AuthedRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (req.user?.role !== 'host') {
      res.status(403).json({ error: 'Only Waiz can create rooms.' });
      return;
    }
    next();
  });
}
