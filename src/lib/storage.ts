import type { Role } from '../../shared/protocol';

export interface StoredRoomSession {
  code: string;
  role: Role;
  name: string;
  sessionToken: string;
  inviteToken?: string;
}

const KEY_PREFIX = 'olc_room_session_';

export function saveRoomSession(session: StoredRoomSession): void {
  try {
    // Use sessionStorage so each browser tab keeps its own seat (e.g. testing
    // Waiz in tab 1 and Amsa via the invite link in tab 2) while still
    // preserving the session across page refreshes.
    sessionStorage.setItem(`${KEY_PREFIX}${session.code.toUpperCase()}`, JSON.stringify(session));
  } catch {
    // Storage unavailable (private mode, quota, etc.)
  }
}

export function loadRoomSession(code: string): StoredRoomSession | null {
  try {
    const raw = sessionStorage.getItem(`${KEY_PREFIX}${code.toUpperCase()}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredRoomSession>;
    if (
      typeof parsed.code === 'string' &&
      (parsed.role === 'host' || parsed.role === 'guest') &&
      typeof parsed.name === 'string' &&
      typeof parsed.sessionToken === 'string'
    ) {
      return {
        code: parsed.code.toUpperCase(),
        role: parsed.role,
        name: parsed.name,
        sessionToken: parsed.sessionToken,
        inviteToken: typeof parsed.inviteToken === 'string' ? parsed.inviteToken : undefined,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function clearRoomSession(code: string): void {
  try {
    sessionStorage.removeItem(`${KEY_PREFIX}${code.toUpperCase()}`);
  } catch {
    // Ignore storage errors
  }
}
