export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, exp);
  return `${value >= 100 || exp === 0 ? value.toFixed(0) : value.toFixed(value >= 10 ? 1 : 2)} ${units[exp]}`;
}

export function shortenHash(hash: string): string {
  if (hash.length <= 16) return hash;
  return `${hash.slice(0, 8)}…${hash.slice(-8)}`;
}

export function parseInviteInput(raw: string): { code: string; inviteToken?: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Try parsing as a full URL
  try {
    const url = trimmed.startsWith('http://') || trimmed.startsWith('https://')
      ? new URL(trimmed)
      : new URL(trimmed, window.location.origin);
    const match = url.pathname.match(/\/room\/([A-Za-z0-9]{6})/i);
    if (match) {
      const code = match[1].toUpperCase();
      const inviteToken = url.searchParams.get('t') ?? undefined;
      return { code, inviteToken };
    }
  } catch {
    // Fall through to plain code parsing
  }

  // Plain 6-character code
  const codeMatch = trimmed.match(/^[A-Za-z0-9]{6}$/);
  if (codeMatch) {
    return { code: trimmed.toUpperCase() };
  }

  return null;
}
