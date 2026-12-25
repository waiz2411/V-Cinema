import { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  FileVideo,
  Fingerprint,
  HardDrive,
  Heart,
  Link2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import type { MovieComparisonResult, MovieMetadata, ParticipantState, Role } from '../../shared/protocol';
import { inspectMovieFile, inspectStreamUrl, type MovieInspectionResult } from '../lib/fileHash';
import { formatBytes, formatTime, shortenHash } from '../lib/format';

interface MovieSelectorProps {
  myRole: Role;
  me: ParticipantState;
  partner: ParticipantState | null;
  comparison: MovieComparisonResult | null;
  selectedMovie: MovieInspectionResult | null;
  onMovieSelected: (result: MovieInspectionResult) => void;
  onClearMovie: () => void;
  onToggleReady: (ready: boolean) => void;
}

export function MovieSelector({
  myRole,
  me,
  partner,
  comparison,
  selectedMovie,
  onMovieSelected,
  onClearMovie,
  onToggleReady,
}: MovieSelectorProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [mode, setMode] = useState<'url' | 'local'>('url');
  const [urlInput, setUrlInput] = useState('');
  const [loadingUrl, setLoadingUrl] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [hashing, setHashing] = useState(false);
  const [hashProgress, setHashProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const handleLoadUrl = async (targetUrl?: string) => {
    const raw = (targetUrl ?? urlInput).trim();
    if (!raw) return;
    setError(null);
    setLoadingUrl(true);
    try {
      const inspected = await inspectStreamUrl(raw);
      onMovieSelected(inspected);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not load that video URL. Make sure it is a direct MP4/WebM link with public or signed read access.',
      );
    } finally {
      setLoadingUrl(false);
    }
  };

  const handleFile = async (file: File) => {
    setError(null);
    setHashing(true);
    setHashProgress(0);
    try {
      const inspected = await inspectMovieFile(file, (pct) => setHashProgress(pct));
      onMovieSelected(inspected);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to inspect movie file.');
    } finally {
      setHashing(false);
      setHashProgress(0);
    }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  };

  const onFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void handleFile(file);
    e.target.value = '';
  };

  const partnerName = myRole === 'host' ? 'Amsa' : 'Waiz';
  const myName = me.name;
  const bothMoviesPicked = Boolean(me.movie && partner?.movie);
  const moviesMatch = Boolean(comparison?.matches);

  return (
    <div className="space-y-5">
      {/* Hidden input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,.mp4,.mkv,.webm,.mov,.m4v"
        className="hidden"
        onChange={onFileInput}
      />

      {/* File / Cloud Stream Selection Area */}
      {!selectedMovie ? (
        <div className="space-y-4">
          {/* Source Mode Tabs */}
          <div className="inline-flex rounded-2xl border border-white/10 bg-[#141421]/80 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('url');
                setError(null);
              }}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium transition-colors ${
                mode === 'url'
                  ? 'bg-gradient-to-r from-[#A78BFA]/25 to-[#EC4899]/25 text-white shadow-sm'
                  : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              <Cloud className="h-3.5 w-3.5" />
              <span>Cloud Stream (R2 / MP4 URL)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('local');
                setError(null);
              }}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium transition-colors ${
                mode === 'local'
                  ? 'bg-gradient-to-r from-[#A78BFA]/25 to-[#EC4899]/25 text-white shadow-sm'
                  : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              <HardDrive className="h-3.5 w-3.5" />
              <span>Local File</span>
            </button>
          </div>

          {mode === 'url' ? (
            <div className="cinema-card rounded-3xl p-6 sm:p-8">
              <div className="flex items-start gap-3.5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#A78BFA]/25 to-[#EC4899]/25 text-[#DDD6FE]">
                  <Link2 className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-white">Stream from Cloudflare R2 or direct link</h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA]">
                    Upload your MP4 once to Cloudflare R2 (free 10 GB, zero egress fees) and paste the direct HTTPS link here.{' '}
                    <span className="text-white/90">{partnerName}</span> will get a one-click button to load the exact same stream.
                  </p>
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleLoadUrl();
                }}
                className="mt-5 flex flex-col gap-3 sm:flex-row"
              >
                <input
                  type="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://pub-xxxx.r2.dev/our-movie.mp4"
                  disabled={loadingUrl}
                  className="w-full flex-1 rounded-xl border border-white/10 bg-[#09090F]/80 px-4 py-3 text-sm text-white placeholder-[#A1A1AA]/50 outline-none transition-colors focus:border-[#A78BFA]/60"
                />
                <button
                  type="submit"
                  disabled={loadingUrl || !urlInput.trim()}
                  className="cinema-btn-primary inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {loadingUrl ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Loading...</span>
                    </>
                  ) : (
                    <span>Load Movie</span>
                  )}
                </button>
              </form>
            </div>
          ) : (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              onClick={() => !hashing && fileInputRef.current?.click()}
              className={`cinema-card group relative flex cursor-pointer flex-col items-center justify-center rounded-3xl border-2 border-dashed px-6 py-14 text-center transition-all duration-200 ${
                dragging
                  ? 'border-[#EC4899] bg-[#EC4899]/10'
                  : 'border-white/15 hover:border-[#A78BFA]/60 hover:bg-white/[0.02]'
              }`}
            >
              {hashing ? (
                <div className="flex flex-col items-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#A78BFA]/15">
                    <Loader2 className="h-7 w-7 animate-spin text-[#A78BFA]" />
                  </div>
                  <h3 className="mt-4 text-base font-semibold text-white">Verifying movie fingerprint...</h3>
                  <p className="mt-1 text-xs text-[#A1A1AA]">
                    Computing local SHA-256 fingerprint. Your file never leaves your laptop.
                  </p>
                  <div className="mt-4 h-1.5 w-60 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#A78BFA] to-[#EC4899] transition-all duration-200"
                      style={{ width: `${Math.max(8, hashProgress)}%` }}
                    />
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#A78BFA]/20 to-[#EC4899]/20 text-[#DDD6FE] transition-transform group-hover:scale-105">
                    <Upload className="h-6 w-6" />
                  </div>
                  <h3 className="mt-4 text-lg font-semibold text-white">Choose tonight&apos;s movie</h3>
                  <p className="mt-1.5 max-w-md text-sm text-[#A1A1AA]">
                    Drag and drop your movie file here, or click to browse. MP4 (H.264 + AAC) gives the smoothest browser playback.
                  </p>
                  <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-4 py-1.5 text-xs text-[#A1A1AA]">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Stays 100% on your device &middot; Never uploaded</span>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="cinema-card rounded-3xl p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#A78BFA]/25 to-[#EC4899]/20 text-[#DDD6FE]">
                <FileVideo className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wider text-[#A78BFA]">
                  Your selected movie
                </p>
                <h3 className="mt-0.5 break-all text-base font-semibold text-white">
                  {selectedMovie.metadata.name}
                </h3>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#A1A1AA]">
                  {selectedMovie.metadata.sourceType === 'url' ? (
                    <span className="inline-flex items-center gap-1 text-[#DDD6FE]">
                      <Cloud className="h-3 w-3" /> Cloud Stream
                    </span>
                  ) : (
                    <span>{formatBytes(selectedMovie.metadata.size)}</span>
                  )}
                  <span>{formatTime(selectedMovie.metadata.duration)}</span>
                  {selectedMovie.metadata.videoWidth && selectedMovie.metadata.videoHeight ? (
                    <span>
                      {selectedMovie.metadata.videoWidth}&times;{selectedMovie.metadata.videoHeight}
                    </span>
                  ) : null}
                  {selectedMovie.metadata.sourceType !== 'url' && (
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#A1A1AA]/90">
                      <Fingerprint className="h-3 w-3 text-[#EC4899]" />
                      {shortenHash(selectedMovie.metadata.sha256)}
                      {selectedMovie.metadata.hashMode === 'sampled' ? ' (fast)' : ''}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                onClearMovie();
                fileInputRef.current?.click();
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-white/90 transition-colors hover:bg-white/[0.08]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Replace movie
            </button>
          </div>

          {/* Compatibility note */}
          <div
            className={`mt-4 flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs ${
              selectedMovie.compatibility === 'good'
                ? 'border border-emerald-500/20 bg-emerald-500/10 text-emerald-200'
                : 'border border-amber-500/25 bg-amber-500/10 text-amber-200'
            }`}
          >
            {selectedMovie.compatibility === 'good' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            )}
            <span>{selectedMovie.compatibilityNote}</span>
          </div>

          {/* Local Video Preview */}
          <div className="mt-4 overflow-hidden rounded-2xl border border-white/10 bg-black">
            <video
              src={selectedMovie.objectUrl}
              controls
              playsInline
              preload="metadata"
              className="aspect-video w-full object-contain"
            />
          </div>
          <p className="mt-2.5 text-center text-[11px] text-[#A1A1AA]">
            Movies stay private on each device and are never uploaded. Make sure{' '}
            <span className="font-medium text-white">{partnerName}</span> selects the same file locally to start together.
          </p>
        </div>
      )}

      {/* Partner movie prompt when partner chose a file or cloud stream and you haven't yet */}
      {!me.movie && partner?.movie && (
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-[#A78BFA]/30 bg-[#A78BFA]/10 p-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs font-semibold text-[#DDD6FE]">
              {partnerName} already selected tonight&apos;s movie:
            </p>
            <p className="mt-1 break-all text-sm font-medium text-white">
              {partner.movie.name}
            </p>
            <p className="mt-1 text-xs text-[#A1A1AA]">
              {partner.movie.sourceType === 'url'
                ? `${formatTime(partner.movie.duration)} · Cloud stream ready — click to load the same movie.`
                : `${formatBytes(partner.movie.size)} · ${formatTime(partner.movie.duration)} — Choose the same file on your device above.`}
            </p>
          </div>
          {partner.movie.sourceType === 'url' && partner.movie.streamUrl && (
            <button
              type="button"
              disabled={loadingUrl}
              onClick={() => {
                setUrlInput(partner.movie!.streamUrl!);
                void handleLoadUrl(partner.movie!.streamUrl!);
              }}
              className="cinema-btn-primary inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-50"
            >
              {loadingUrl ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Loading...</span>
                </>
              ) : (
                <>
                  <Cloud className="h-3.5 w-3.5" />
                  <span>Load {partnerName}&apos;s Stream</span>
                </>
              )}
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {/* Comparison & Match Status Card */}
      {bothMoviesPicked && comparison && !comparison.matches && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
            <div className="w-full">
              <h4 className="text-sm font-semibold text-amber-100">
                Looks like we selected different movies! Let&apos;s choose the same one.
              </h4>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                <DiffPill label="Filename" ok={comparison.nameMatches} />
                <DiffPill label="File size" ok={comparison.sizeMatches} />
                <DiffPill label="Duration" ok={comparison.durationMatches} />
                <DiffPill label="SHA-256" ok={comparison.hashMatches && comparison.hashModeMatches} />
              </div>
              {partner?.movie && (
                <p className="mt-3 text-xs text-amber-200/80">
                  {partnerName} picked: <span className="font-medium text-white">{partner.movie.name}</span> ({formatBytes(partner.movie.size)})
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Participant File & Readiness Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <ParticipantMovieCard
          name={myName}
          label="You"
          connected={me.connected}
          movie={me.movie}
          ready={me.ready}
          isMatched={moviesMatch}
        />
        <ParticipantMovieCard
          name={partner?.name ?? partnerName}
          label="Partner"
          connected={Boolean(partner?.connected)}
          movie={partner?.movie ?? null}
          ready={Boolean(partner?.ready)}
          isMatched={moviesMatch}
        />
      </div>

      {/* Ready Action Bar */}
      <div className="cinema-card flex flex-col items-center justify-between gap-4 rounded-3xl p-5 sm:flex-row sm:px-6">
        <div>
          {!partner?.connected ? (
            <>
              <p className="text-sm font-semibold text-white">Waiting for {partnerName} to join...</p>
              <p className="mt-0.5 text-xs text-[#A1A1AA]">
                Share the invitation link so both screens can get ready together.
              </p>
            </>
          ) : !bothMoviesPicked ? (
            <>
              <p className="text-sm font-semibold text-white">Everything ready?</p>
              <p className="mt-0.5 text-xs text-[#A1A1AA]">
                Both of you need to select the same movie file before starting the countdown.
              </p>
            </>
          ) : !moviesMatch ? (
            <>
              <p className="text-sm font-semibold text-amber-200">Movie files don&apos;t match yet</p>
              <p className="mt-0.5 text-xs text-[#A1A1AA]">
                Pick identical copies so your playback stays perfectly frame-synced.
              </p>
            </>
          ) : me.ready && partner.ready ? (
            <>
              <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-white">
                Tonight, it&apos;s movie time. <Heart className="h-4 w-4 fill-[#EC4899] text-[#EC4899]" />
              </p>
              <p className="mt-0.5 text-xs text-[#A1A1AA]">Starting synchronized countdown...</p>
            </>
          ) : (
            <>
              <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-300">
                <CheckCircle2 className="h-4 w-4" /> Same movie verified!
              </p>
              <p className="mt-0.5 text-xs text-[#A1A1AA]">
                {me.ready
                  ? `Waiting for ${partnerName} to click Ready...`
                  : `Click Ready when you're cozy and set to start.`}
              </p>
            </>
          )}
        </div>

        <button
          type="button"
          disabled={!moviesMatch || !partner?.connected}
          onClick={() => onToggleReady(!me.ready)}
          className={`inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-full px-7 py-3 text-sm font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-40 ${
            me.ready
              ? 'border border-emerald-400/40 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
              : 'cinema-btn-primary text-white'
          }`}
        >
          <Heart className={`h-4 w-4 ${me.ready ? 'fill-emerald-300 text-emerald-300' : 'fill-white text-white'}`} />
          <span>{me.ready ? "I'm Ready! (Undo)" : "I'm Ready"}</span>
        </button>
      </div>
    </div>
  );
}

function DiffPill({ label, ok }: { label: string; ok: boolean }) {
  return (
    <div
      className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-medium ${
        ok
          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
          : 'border-rose-500/30 bg-rose-500/15 text-rose-200'
      }`}
    >
      <span>{ok ? '✓' : '✕'}</span>
      <span>{label}</span>
    </div>
  );
}

function ParticipantMovieCard({
  name,
  label,
  connected,
  movie,
  ready,
  isMatched,
}: {
  name: string;
  label: string;
  connected: boolean;
  movie: MovieMetadata | null;
  ready: boolean;
  isMatched: boolean;
}) {
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#141421]/80 p-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${
              connected ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]' : 'bg-zinc-600'
            }`}
          />
          <span className="text-sm font-semibold text-white">{name}</span>
          <span className="text-[11px] text-[#A1A1AA]">({label})</span>
        </div>

        {ready && isMatched ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
            Ready ❤️
          </span>
        ) : movie ? (
          <span className="rounded-full bg-[#A78BFA]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#DDD6FE]">
            File chosen
          </span>
        ) : (
          <span className="text-[11px] text-[#A1A1AA]">
            {connected ? 'Choosing...' : 'Not joined'}
          </span>
        )}
      </div>

      <p className="mt-2.5 truncate text-xs text-[#A1A1AA]">
        {movie ? movie.name : connected ? 'No movie selected yet' : 'Waiting to connect...'}
      </p>
    </div>
  );
}
