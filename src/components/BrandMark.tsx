import { Heart } from 'lucide-react';

interface BrandMarkProps {
  compact?: boolean;
}

export function BrandMark({ compact = false }: BrandMarkProps) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className={`relative flex items-center justify-center rounded-xl border border-white/15 bg-gradient-to-br from-[#A78BFA]/25 to-[#EC4899]/25 shadow-lg shadow-purple-950/30 ${
          compact ? 'h-9 w-9 text-xs' : 'h-11 w-11 text-sm'
        }`}
      >
        <span className="font-semibold tracking-tight text-white">
          W<span className="text-[#EC4899]">&amp;</span>A
        </span>
      </div>
      <div className="flex flex-col leading-none">
        <span
          className={`font-semibold tracking-tight text-white ${compact ? 'text-sm' : 'text-base'}`}
        >
          Our Little Cinema
        </span>
        {!compact && (
          <span className="mt-1 inline-flex items-center gap-1 text-[11px] uppercase tracking-[0.2em] text-[#A1A1AA]">
            Waiz <Heart className="h-2.5 w-2.5 fill-[#EC4899] text-[#EC4899]" /> Amsa
          </span>
        )}
      </div>
    </div>
  );
}

export function MovieNightIllustration() {
  return (
    <div className="relative mx-auto flex h-48 w-full max-w-md items-center justify-center">
      {/* Soft glow behind illustration */}
      <div className="absolute h-40 w-64 rounded-full bg-gradient-to-r from-[#A78BFA]/20 via-[#EC4899]/18 to-[#A78BFA]/20 blur-3xl animate-pulse-soft" />

      {/* Decorative film ticket & dual-screen cinema emblem */}
      <svg
        viewBox="0 0 420 180"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="relative z-10 h-full w-full drop-shadow-[0_18px_38px_rgba(0,0,0,0.55)]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="screenGradL" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#1E1B31" />
            <stop offset="100%" stopColor="#141421" />
          </linearGradient>
          <linearGradient id="screenGradR" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#261A2E" />
            <stop offset="100%" stopColor="#141421" />
          </linearGradient>
          <linearGradient id="accentLine" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#A78BFA" />
            <stop offset="50%" stopColor="#EC4899" />
            <stop offset="100%" stopColor="#A78BFA" />
          </linearGradient>
          <linearGradient id="heartFill" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#A78BFA" />
            <stop offset="100%" stopColor="#EC4899" />
          </linearGradient>
        </defs>

        {/* Stars */}
        <circle cx="52" cy="30" r="1.6" fill="#DDD6FE" opacity="0.7" />
        <circle cx="372" cy="28" r="1.8" fill="#FBCFE8" opacity="0.8" />
        <circle cx="210" cy="22" r="1.4" fill="#FFFFFF" opacity="0.6" />
        <circle cx="122" cy="18" r="1.1" fill="#A78BFA" opacity="0.65" />
        <circle cx="298" cy="20" r="1.2" fill="#EC4899" opacity="0.65" />

        {/* Left Laptop / Screen (Waiz) */}
        <rect x="34" y="48" width="144" height="88" rx="12" fill="url(#screenGradL)" stroke="rgba(167,139,250,0.45)" strokeWidth="1.5" />
        <rect x="44" y="58" width="124" height="68" rx="6" fill="#0B0B14" />
        {/* Film glow */}
        <ellipse cx="106" cy="92" rx="44" ry="20" fill="#A78BFA" opacity="0.16" />
        <path d="M98 83L118 92L98 101V83Z" fill="#A78BFA" opacity="0.85" />
        {/* Laptop base */}
        <path d="M22 140C22 138.3 23.3 137 25 137H187C188.7 137 190 138.3 190 140C190 143.9 186.9 147 183 147H29C25.1 147 22 143.9 22 140Z" fill="#232038" stroke="rgba(255,255,255,0.1)" />

        {/* Right Laptop / Screen (Amsa) */}
        <rect x="242" y="48" width="144" height="88" rx="12" fill="url(#screenGradR)" stroke="rgba(236,72,153,0.45)" strokeWidth="1.5" />
        <rect x="252" y="58" width="124" height="68" rx="6" fill="#0B0B14" />
        {/* Film glow */}
        <ellipse cx="314" cy="92" rx="44" ry="20" fill="#EC4899" opacity="0.16" />
        <path d="M306 83L326 92L306 101V83Z" fill="#EC4899" opacity="0.85" />
        {/* Laptop base */}
        <path d="M230 140C230 138.3 231.3 137 233 137H395C396.7 137 398 138.3 398 140C398 143.9 394.9 147 391 147H237C233.1 147 230 143.9 230 140Z" fill="#2A1F33" stroke="rgba(255,255,255,0.1)" />

        {/* Sync Beam connecting the two screens */}
        <path d="M178 92C194 92 226 92 242 92" stroke="url(#accentLine)" strokeWidth="2" strokeDasharray="4 4" opacity="0.8" />

        {/* Heart node in the center */}
        <circle cx="210" cy="92" r="21" fill="#141421" stroke="url(#accentLine)" strokeWidth="1.6" />
        <path
          d="M210 101.2C210 101.2 199.5 94.7 199.5 87.8C199.5 83.9 202.5 81 206.1 81C208.1 81 209.6 82 210 83.5C210.4 82 211.9 81 213.9 81C217.5 81 220.5 83.9 220.5 87.8C220.5 94.7 210 101.2 210 101.2Z"
          fill="url(#heartFill)"
        />

        {/* Labels */}
        <text x="106" y="167" textAnchor="middle" fill="#A1A1AA" fontSize="11" fontFamily="Plus Jakarta Sans, sans-serif" letterSpacing="1.6">WAIZ</text>
        <text x="314" y="167" textAnchor="middle" fill="#A1A1AA" fontSize="11" fontFamily="Plus Jakarta Sans, sans-serif" letterSpacing="1.6">AMSA</text>
      </svg>
    </div>
  );
}
