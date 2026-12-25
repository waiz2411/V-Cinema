import { useState } from 'react';
import { ArrowRight, Link2, LogOut, Plus, X } from 'lucide-react';
import type { AuthUser } from '../../shared/protocol';
import { createRoom } from '../lib/api';
import { parseInviteInput } from '../lib/format';
import { saveRoomSession } from '../lib/storage';
import { BrandMark } from './BrandMark';

interface LandingPageProps {
  user: AuthUser;
  onEnterRoom: (code: string, inviteToken?: string) => void;
  onSignOut: () => void;
  initialError?: string | null;
}

export function LandingPage({ user, onEnterRoom, onSignOut, initialError }: LandingPageProps) {
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [joinInput, setJoinInput] = useState('');
  const [inviteTokenInput, setInviteTokenInput] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);

  const isHost = user.role === 'host';

  const handleCreateRoom = async () => {
    setError(null);
    setCreating(true);
    try {
      const created = await createRoom();
      saveRoomSession({
        code: created.code,
        role: 'host',
        name: created.name,
        sessionToken: created.sessionToken,
        inviteToken: created.inviteToken,
      });
      onEnterRoom(created.code);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create a room right now.');
    } finally {
      setCreating(false);
    }
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = parseInviteInput(joinInput);
    if (!parsed) {
      setError('Paste the full invite link, or enter the 6-character room code.');
      return;
    }

    const token = parsed.inviteToken || inviteTokenInput.trim() || undefined;
    if (!token) {
      setError('This private room requires the full invite link.');
      return;
    }

    setShowJoinModal(false);
    onEnterRoom(parsed.code, token);
  };

  return (
    <div className="cinema-ambient-bg relative flex min-h-screen flex-col overflow-hidden">
      {/* Top Navigation */}
      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-6">
        <BrandMark />
        <div className="flex items-center gap-3">
          <div className="hidden items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1.5 text-xs text-[#A1A1AA] sm:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            <span className="font-medium text-white">{user.name}</span>
            <span>({isHost ? 'Host' : 'Guest'})</span>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-[#A1A1AA] transition-colors hover:bg-white/[0.08] hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-6 pb-20 pt-8 text-center">
        <h1 className="animate-slide-in-fade font-serif text-4xl tracking-tight text-white sm:text-5xl">
          Hi, {user.name}
        </h1>
        <p className="animate-slide-in-fade mt-3 max-w-md text-sm text-[#A1A1AA]">
          {isHost
            ? 'Create a room and share the invite link with Amsa, or join an existing room.'
            : 'Paste the invite link from Waiz to join the watch room.'}
        </p>

        {error && (
          <div className="mt-5 max-w-md rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            {error}
          </div>
        )}

        <div
          className={`animate-slide-in-fade mt-8 grid w-full gap-4 ${
            isHost ? 'max-w-xl grid-cols-1 sm:grid-cols-2' : 'max-w-sm grid-cols-1'
          }`}
        >
          {/* Only Waiz (Host) can create a room */}
          {isHost && (
            <button
              type="button"
              disabled={creating}
              onClick={handleCreateRoom}
              className="cinema-card group flex cursor-pointer flex-col items-start rounded-2xl p-6 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-[#A78BFA]/50 hover:shadow-xl hover:shadow-purple-950/30 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-[#A78BFA]/25 to-[#EC4899]/25 text-[#DDD6FE] transition-transform group-hover:scale-105">
                <Plus className="h-5 w-5" />
              </div>
              <h2 className="mt-4 text-base font-semibold text-white">
                {creating ? 'Creating room...' : 'Create Room'}
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-[#A1A1AA]">
                Start a new private room and get the invite link.
              </p>
              <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-[#A78BFA]">
                Create room <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </span>
            </button>
          )}

          {/* Join Room (available to both Waiz and Amsa) */}
          <button
            type="button"
            onClick={() => {
              setError(null);
              setShowJoinModal(true);
            }}
            className="cinema-card group flex cursor-pointer flex-col items-start rounded-2xl p-6 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-[#EC4899]/50 hover:shadow-xl hover:shadow-pink-950/30"
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-[#EC4899]/25 to-[#A78BFA]/25 text-[#FBCFE8] transition-transform group-hover:scale-105">
              <Link2 className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-base font-semibold text-white">Join Room</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[#A1A1AA]">
              Paste an invite link to enter the room.
            </p>
            <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-[#EC4899]">
              Paste invite link <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
            </span>
          </button>
        </div>
      </main>

      {/* Join Room Modal */}
      {showJoinModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Join Room"
        >
          <div className="cinema-card animate-slide-in-fade relative w-full max-w-md rounded-3xl p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => setShowJoinModal(false)}
              className="absolute right-4 top-4 cursor-pointer rounded-full p-1.5 text-[#A1A1AA] transition-colors hover:bg-white/10 hover:text-white"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>

            <h2 className="text-lg font-semibold text-white">Join Room</h2>
            <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA]">
              Paste the invite link to open the room automatically.
            </p>

            <form onSubmit={handleJoinSubmit} className="mt-5 space-y-4">
              <div>
                <label htmlFor="invite-input" className="mb-1.5 block text-xs font-medium text-white/85">
                  Invite link
                </label>
                <input
                  id="invite-input"
                  type="text"
                  autoFocus
                  value={joinInput}
                  onChange={(e) => setJoinInput(e.target.value)}
                  placeholder="https://.../room/AB12CD?t=..."
                  className="w-full rounded-xl border border-white/10 bg-[#09090F]/80 px-3.5 py-2.5 text-sm text-white placeholder-[#A1A1AA]/50 outline-none transition-colors focus:border-[#EC4899]/60"
                />
              </div>

              {joinInput.trim().length === 6 && !joinInput.includes('/') && (
                <div>
                  <label htmlFor="token-input" className="mb-1.5 block text-xs font-medium text-white/85">
                    Invite token
                  </label>
                  <input
                    id="token-input"
                    type="text"
                    value={inviteTokenInput}
                    onChange={(e) => setInviteTokenInput(e.target.value)}
                    placeholder="Paste the token after ?t="
                    className="w-full rounded-xl border border-white/10 bg-[#09090F]/80 px-3.5 py-2.5 text-sm text-white placeholder-[#A1A1AA]/50 outline-none transition-colors focus:border-[#EC4899]/60"
                  />
                </div>
              )}

              {error && (
                <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                  {error}
                </p>
              )}

              <button
                type="submit"
                className="cinema-btn-primary w-full cursor-pointer rounded-xl py-2.5 text-sm font-semibold text-white"
              >
                Join Room
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
