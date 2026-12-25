import type { CreateRoomResponse, JoinRoomResponse } from '../../shared/protocol';

async function parseErrorMessage(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { error?: string };
    if (data && typeof data.error === 'string') return data.error;
  } catch {
    // Ignore parse error
  }
  return `Request failed (${res.status}).`;
}

export async function createRoom(): Promise<CreateRoomResponse> {
  const res = await fetch('/api/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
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
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(opts),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }
  return (await res.json()) as JoinRoomResponse;
}
