import type {
  AuthUser,
  CreateRoomResponse,
  JoinRoomResponse,
  LoginResponse,
} from '../../shared/protocol';
import { loadAuthSession } from './storage';

async function parseErrorMessage(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { error?: string };
    if (data && typeof data.error === 'string') return data.error;
  } catch {
    // Ignore parse error
  }
  return `Request failed (${res.status}).`;
}

function getAuthHeaders(): Record<string, string> {
  const session = loadAuthSession();
  if (!session?.token) return { 'Content-Type': 'application/json' };
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${session.token}`,
  };
}

export async function login(email: string, password: string): Promise<LoginResponse> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }
  return (await res.json()) as LoginResponse;
}

export async function fetchMe(token: string): Promise<AuthUser> {
  const res = await fetch('/api/auth/me', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }
  const data = (await res.json()) as { user: AuthUser };
  return data.user;
}

export async function createRoom(): Promise<CreateRoomResponse> {
  const res = await fetch('/api/rooms', {
    method: 'POST',
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }
  return (await res.json()) as CreateRoomResponse;
}

export async function joinRoom(
  code: string,
  opts: { inviteToken?: string; sessionToken?: string },
): Promise<JoinRoomResponse> {
  const res = await fetch(`/api/rooms/${encodeURIComponent(code.toUpperCase())}/join`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(opts),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }
  return (await res.json()) as JoinRoomResponse;
}
