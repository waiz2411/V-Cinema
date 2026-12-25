import { useState } from 'react';
import { ArrowRight, Film, Heart, Link2, Lock, Plus, Sparkles, X } from 'lucide-react';
import { createRoom } from '../lib/api';
import { parseInviteInput } from '../lib/format';
import { saveRoomSession } from '../lib/storage';
import { BrandMark, MovieNightIllustration } from './BrandMark';

interface LandingPageProps {
  onEnterRoom: (code: string, inviteToken?: string) => void;
  initialError?: string | null;
}

export function LandingPage({ onEnterRoom, initialError }: LandingPageProps) {
  const [entered, setEntered] = useState(false);
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [joinInput, setJoinInput] = useState('');
  const [inviteTokenInput, setInviteTokenInput] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);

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
      setError(err instanceof Error ? err.message : 'Unable to create a movie room right now.');
    } finally {
      setCreating(false);
    }
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = parseInviteInput(joinInput);
    if (!parsed) {
      setError('Paste the full invitation link from Waiz, or enter the 6-character room code.');
      return;
    }

    const token = parsed.inviteToken || inviteTokenInput.trim() || undefined;
    if (!token) {
      setError('This private room requires the invitation link (or invite token) for security.');
      return;
    }

    setShowJoinModal(false);
    onEnterRoom(parsed.code, token);
  };

  return (
    <div className="cinema-ambient-bg relative flex min-h-screen flex-col overflow-hidden">
      {/* Subtle decorative border glow */}
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(167,139,250,0.08),transparent_55%)]" />

      {/* Top Navigation */}
      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-6">
        <BrandMark />
        <div className="hidden items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1.5 text-xs text-[#A1A1AA] sm:inline-flex">
          <Lock className="h-3.5 w-3.5 text-[#A78BFA]" />
          <span>Private room &middot; Zero uploads</span>
        </div>
      </header>

      {/* Main Hero */}
      <main className="relative z-10 mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center px-6 pb-16 pt-6 text-center">
        <div className="animate-slide-in-fade inline-flex items-center gap-2 rounded-full border border-[#A78BFA]/30 bg-[#A78BFA]/10 px-4 py-1.5 text-xs font-medium tracking-wide text-[#DDD6FE]">
          <Sparkles className="h-3.5 w-3.5 text-[#EC4899]" />
          <span>W&amp;A presents</span>
        </div>

        <h1 className="animate-slide-in-fade mt-6 font-serif text-5xl leading-[1.04] tracking-tight sm:text-7xl md:text-[5.25rem]">
          <span className="cinema-gradient-text">Our Little Cinema</span>
        </h1>

        <p className="animate-slide-in-fade mt-5 text-lg font-medium text-white/90 sm:text-xl">
          Two screens. One movie. Together.
        </p>

        <p className="animate-slide-in-fade mt-2 max-w-lg text-sm leading-relaxed text-[#A1A1AA] sm:text-base">
          Distance doesn&apos;t have to mean watching alone. Your own little cinema, wherever you are.
        </p>

        {/* Decorative movie night visual */}
        <div className="my-8 w-full">
          <MovieNightIllustration />
        </div>

        {error && (
          <div className="mb-5 max-w-md rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            {error}
          </div>
        )}

        {!entered ? (
          <div className="animate-slide-in-fade flex flex-col items-center gap-4">
            <button
              type="button"
              onClick={() => setEntered(true)}
              className="cinema-btn-primary inline-flex cursor-pointer items-center gap-2.5 rounded-full px-8 py-3.5 text-sm font-semibold text-white sm:text-base"
            >
              <span>Enter Our Cinema</span>
              <ArrowRight className="h-4 w-4" />
            </button>
            <p className="inline-flex items-center gap-1.5 text-xs text-[#A1A1AA]">
              <span>Private movie nights for Waiz &amp; Amsa</span>
              <Heart className="h-3 w-3 fill-[#EC4899] text-[#EC4899]" />
            </p>
          </div>
        ) : (
          <div className="animate-slide-in-fade grid w-full max-w-xl grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Create a Movie Room */}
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
                {creating ? 'Opening room...' : 'Create a Movie Room'}
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-[#A1A1AA]">
                Start a private room as <span className="text-white/90">Waiz (Host)</span> and get a secure invitation link for Amsa.
              </p>
              <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-[#A78BFA]">
                Create room <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </span>
            </button>

            {/* Join a Movie Room */}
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
              <h2 className="mt-4 text-base font-semibold text-white">Join a Movie Room</h2>
              <p className="mt-1.5 text-xs leading-relaxed text-[#A1A1AA]">
                Join as <span className="text-white/90">Amsa (Guest)</span> using the invitation link Waiz shared with you.
              </p>
              <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-[#EC4899]">
                Paste invite link <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </span>
            </button>
          </div>
        )}

        {/* Feature hints */}
        <div className="mt-14 grid w-full max-w-2xl grid-cols-1 gap-3 text-left sm:grid-cols-3">
          {[
            {
              icon: Lock,
              title: 'Private & local',
              desc: 'Movie files never leave your laptop. Only SHA-256 fingerprints are checked.',
            },
            {
              icon: Film,
              title: '3… 2… 1… Together',
              desc: 'Server-synced countdown launches both screens on the same moment.',
            },
            {
              icon: Heart,
              title: 'Made for two',
              desc: 'Auto drift correction, reactions, and quick notes just for W&A.',
            },
          ].map(({ icon: Icon, title, desc }) => (
            <div
              key={title}
              className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4"
            >
              <Icon className="h-4 w-4 text-[#A78BFA]" />
              <h3 className="mt-2.5 text-xs font-semibold text-white/90">{title}</h3>
              <p className="mt-1 text-[11px] leading-relaxed text-[#A1A1AA]">{desc}</p>
            </div>
          ))}
        </div>
      </main>

      {/* Footer */}
      <footer className="relative z-10 border-t border-white/[0.05] px-6 py-4 text-center text-[11px] text-[#A1A1AA]/80">
        Our Little Cinema &middot; W&amp;A Private Watch Party
      </footer>

      {/* Join Room Modal */}
      {showJoinModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Join a Movie Room"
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

            <h2 className="text-lg font-semibold text-white">Join a Movie Room</h2>
            <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA]">
              Paste the invitation link Waiz sent you. Both the room code and private access token will be filled automatically.
            </p>

            <form onSubmit={handleJoinSubmit} className="mt-5 space-y-4">
              <div>
                <label htmlFor="invite-input" className="mb-1.5 block text-xs font-medium text-white/85">
                  Invitation link or room code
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
                    Private invite token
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
                Join as Amsa
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
