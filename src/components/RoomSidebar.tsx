import { useState } from 'react';
import {
  Check,
  Copy,
  Film,
  Heart,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  QUICK_MESSAGES,
  REACTION_EMOJIS,
  type PublicRoomState,
  type QuickMessage,
  type ReactionEmoji,
  type Role,
} from '../../shared/protocol';
import type { SyncIndicatorStatus } from '../hooks/useVideoSync';

interface RoomSidebarProps {
  roomState: PublicRoomState;
  myRole: Role;
  inviteUrl: string | null;
  syncStatus: SyncIndicatorStatus;
  driftMs: number;
  lastRttMs: number | null;
  moviesMatched: boolean;
  onSendReaction: (emoji: ReactionEmoji) => void;
  onSendQuickMessage: (text: QuickMessage) => void;
  onReplayCountdown: () => void;
  onReplaceMovie: () => void;
  showPlayerActions: boolean;
}

export function RoomSidebar({
  roomState,
  myRole,
  inviteUrl,
  syncStatus,
  driftMs,
  lastRttMs,
  moviesMatched,
  onSendReaction,
  onSendQuickMessage,
  onReplayCountdown,
  onReplaceMovie,
  showPlayerActions,
}: RoomSidebarProps) {
  const [copied, setCopied] = useState(false);

  const host = roomState.participants.host;
  const guest = roomState.participants.guest;
  const bothConnected = host.connected && Boolean(guest?.connected);

  const handleCopyInvite = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback
      window.prompt('Copy this invitation link for Amsa:', inviteUrl);
    }
  };

  let syncText = 'Waiting for your partner...';
  let syncColor = 'text-[#A1A1AA] border-white/10 bg-white/[0.04]';
  let dotColor = 'bg-zinc-500';

  if (bothConnected) {
    if (syncStatus === 'buffering') {
      syncText = 'Buffering — holding sync...';
      syncColor = 'text-amber-200 border-amber-500/25 bg-amber-500/10';
      dotColor = 'bg-amber-400';
    } else if (syncStatus === 'adjusting') {
      syncText = 'Adjusting synchronization...';
      syncColor = 'text-[#DDD6FE] border-[#A78BFA]/30 bg-[#A78BFA]/10';
      dotColor = 'bg-[#A78BFA]';
    } else {
      syncText = 'Together and in sync.';
      syncColor = 'text-emerald-200 border-emerald-500/25 bg-emerald-500/10';
      dotColor = 'bg-emerald-400';
    }
  }

  return (
    <aside className="flex flex-col gap-4">
      {/* Couple Status Card */}
      <div className="cinema-card rounded-3xl p-5">
        <div className="flex items-center justify-between">
          <div className="inline-flex items-center gap-2 text-base font-semibold text-white">
            <span>Waiz</span>
            <Heart className="h-4 w-4 fill-[#EC4899] text-[#EC4899]" />
            <span>Amsa</span>
          </div>
          <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 font-mono text-[11px] tracking-wider text-[#DDD6FE]">
            {roomState.code}
          </span>
        </div>

        {/* Sync Status Pill */}
        <div className={`mt-4 flex items-center justify-between rounded-2xl border px-3.5 py-2.5 text-xs font-medium ${syncColor}`}>
          <span className="inline-flex items-center gap-2">
            <span className={`h-2 w-2 rounded-full ${dotColor}`} />
            {syncText}
          </span>
          {bothConnected && (
            <span className="font-mono text-[10px] opacity-75">
              {Math.abs(driftMs)}ms
            </span>
          )}
        </div>

        {/* Participant rows */}
        <div className="mt-4 space-y-2.5">
          <ParticipantRow
            name="Waiz"
            roleLabel={myRole === 'host' ? 'Host · You' : 'Host'}
            connected={host.connected}
            ready={host.ready}
            buffering={host.buffering}
            hasMovie={Boolean(host.movie)}
          />
          <ParticipantRow
            name="Amsa"
            roleLabel={myRole === 'guest' ? 'Guest · You' : 'Guest'}
            connected={Boolean(guest?.connected)}
            ready={Boolean(guest?.ready)}
            buffering={Boolean(guest?.buffering)}
            hasMovie={Boolean(guest?.movie)}
          />
        </div>

        {/* Latency & Room meta */}
        <div className="mt-4 flex items-center justify-between border-t border-white/[0.06] pt-3 text-[11px] text-[#A1A1AA]">
          <span className="inline-flex items-center gap-1.5">
            {bothConnected ? (
              <Wifi className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <WifiOff className="h-3.5 w-3.5 text-zinc-500" />
            )}
            {bothConnected ? 'Both connected' : '1 of 2 connected'}
          </span>
          {lastRttMs !== null && (
            <span className="font-mono">{lastRttMs}ms ping</span>
          )}
        </div>
      </div>

      {/* Invite Link Card (Host only) */}
      {myRole === 'host' && inviteUrl && (
        <div className="cinema-card rounded-3xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-white">Invite Amsa</span>
            {guest?.connected && (
              <span className="text-[11px] text-emerald-300">Joined</span>
            )}
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-[#A1A1AA]">
            Send this private link to Amsa so she can join directly.
          </p>
          <div className="mt-3 flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={inviteUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="w-full min-w-0 rounded-xl border border-white/10 bg-[#09090F]/80 px-3 py-2 font-mono text-[11px] text-white/80 outline-none"
            />
            <button
              type="button"
              onClick={() => void handleCopyInvite()}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-white/20"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Reactions Card */}
      <div className="cinema-card rounded-3xl p-5">
        <div className="mb-3 flex items-center gap-1.5 text-xs font-semibold text-white">
          <Sparkles className="h-3.5 w-3.5 text-[#EC4899]" />
          <span>Reactions</span>
        </div>
        <div className="grid grid-cols-5 gap-2">
          {REACTION_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => onSendReaction(emoji)}
              className="flex h-10 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-xl transition-transform hover:scale-110 hover:border-[#EC4899]/40 hover:bg-[#EC4899]/10 active:scale-95"
              aria-label={`Send ${emoji} reaction`}
            >
              {emoji}
            </button>
          ))}
        </div>

        <div className="mt-4">
          <p className="mb-2 text-[11px] font-medium text-[#A1A1AA]">Quick messages</p>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_MESSAGES.map((msg) => (
              <button
                key={msg}
                type="button"
                onClick={() => onSendQuickMessage(msg)}
                className="cursor-pointer rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-[11px] text-white/85 transition-colors hover:border-[#A78BFA]/45 hover:bg-[#A78BFA]/15 hover:text-white"
              >
                {msg}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Theater Actions */}
      {showPlayerActions && (
        <div className="cinema-card rounded-3xl p-4">
          <div className="flex flex-col gap-2">
            <button
              type="button"
              disabled={!bothConnected || !moviesMatched}
              onClick={onReplayCountdown}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#A78BFA]/30 bg-[#A78BFA]/10 px-3.5 py-2.5 text-xs font-medium text-[#DDD6FE] transition-colors hover:bg-[#A78BFA]/20 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Replay 3… 2… 1… Together</span>
            </button>
            <button
              type="button"
              onClick={onReplaceMovie}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs font-medium text-white/85 transition-colors hover:bg-white/[0.08]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Change movie file</span>
            </button>
          </div>
        </div>
      )}

      {/* Selected movie summary */}
      {(roomState.participants.host.movie ?? roomState.participants.guest?.movie) && (
        <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] px-4 py-3 text-[11px] text-[#A1A1AA]">
          <div className="flex items-center gap-1.5 text-white/80">
            <Film className="h-3.5 w-3.5 shrink-0 text-[#A78BFA]" />
            <span className="truncate font-medium">
              {(roomState.participants.host.movie ?? roomState.participants.guest?.movie)?.name}
            </span>
          </div>
        </div>
      )}
    </aside>
  );
}

function ParticipantRow({
  name,
  roleLabel,
  connected,
  ready,
  buffering,
  hasMovie,
}: {
  name: string;
  roleLabel: string;
  connected: boolean;
  ready: boolean;
  buffering: boolean;
  hasMovie: boolean;
}) {
  return (
    <div className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#09090F]/50 px-3 py-2">
      <div className="flex items-center gap-2.5">
        <span
          className={`h-2 w-2 rounded-full ${
            connected ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]' : 'bg-zinc-600'
          }`}
        />
        <div>
          <p className="text-xs font-semibold text-white leading-tight">{name}</p>
          <p className="text-[10px] text-[#A1A1AA]">{roleLabel}</p>
        </div>
      </div>

      <span className="text-[11px] font-medium">
        {!connected ? (
          <span className="text-[#A1A1AA]/70">Offline</span>
        ) : buffering ? (
          <span className="text-amber-300">Buffering</span>
        ) : ready ? (
          <span className="text-emerald-300">Ready ❤️</span>
        ) : hasMovie ? (
          <span className="text-[#DDD6FE]">Movie set</span>
        ) : (
          <span className="text-[#A1A1AA]">Connected</span>
        )}
      </span>
    </div>
  );
}
