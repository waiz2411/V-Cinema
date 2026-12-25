import { useEffect, useState } from 'react';
import { Heart } from 'lucide-react';

interface CountdownOverlayProps {
  countdownStartAt: number;
  getServerNow: () => number;
  onFinished?: () => void;
}

type CountdownPhase = 'intro' | '3' | '2' | '1' | 'together' | 'done';

export function CountdownOverlay({ countdownStartAt, getServerNow, onFinished }: CountdownOverlayProps) {
  const [phase, setPhase] = useState<CountdownPhase>('intro');
  const [remainingMs, setRemainingMs] = useState(() => Math.max(0, countdownStartAt - getServerNow()));

  useEffect(() => {
    let rafId = 0;
    let doneTimer: number | null = null;
    let finishedCalled = false;

    const tick = () => {
      const diff = countdownStartAt - getServerNow();
      setRemainingMs(Math.max(0, diff));

      if (diff > 3200) {
        setPhase('intro');
      } else if (diff > 2200) {
        setPhase('3');
      } else if (diff > 1200) {
        setPhase('2');
      } else if (diff > 200) {
        setPhase('1');
      } else {
        setPhase('together');
        if (!finishedCalled) {
          finishedCalled = true;
          doneTimer = window.setTimeout(() => {
            setPhase('done');
            onFinished?.();
          }, 900);
        }
        return;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      if (doneTimer) window.clearTimeout(doneTimer);
    };
  }, [countdownStartAt, getServerNow, onFinished]);

  if (phase === 'done') return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#09090F]/92 backdrop-blur-xl"
      aria-live="assertive"
    >
      {/* Ambient cinematic spotlight */}
      <div className="pointer-events-none absolute h-[420px] w-[420px] rounded-full bg-gradient-to-tr from-[#A78BFA]/25 via-[#EC4899]/20 to-transparent blur-[110px] animate-pulse-soft" />

      <div className="relative z-10 flex flex-col items-center px-6 text-center">
        <div className="mb-8 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-4 py-1.5 text-xs uppercase tracking-[0.22em] text-[#A1A1AA]">
          <span>Waiz</span>
          <Heart className="h-3 w-3 fill-[#EC4899] text-[#EC4899]" />
          <span>Amsa</span>
        </div>

        {phase === 'intro' && (
          <div key="intro" className="animate-countdown-pop flex flex-col items-center">
            <p className="font-serif text-4xl text-white sm:text-6xl">
              Tonight, it&apos;s movie time.
            </p>
            <p className="mt-4 text-sm text-[#A1A1AA]">
              Synchronizing both screens...
            </p>
          </div>
        )}

        {(phase === '3' || phase === '2' || phase === '1') && (
          <div key={phase} className="animate-countdown-pop flex flex-col items-center">
            <span className="cinema-gradient-text font-serif text-[9rem] leading-none sm:text-[12rem]">
              {phase}
            </span>
          </div>
        )}

        {phase === 'together' && (
          <div key="together" className="animate-countdown-pop flex flex-col items-center">
            <span className="cinema-gradient-text font-serif text-5xl leading-tight sm:text-7xl">
              TOGETHER!
            </span>
            <Heart className="mt-4 h-12 w-12 fill-[#EC4899] text-[#EC4899] drop-shadow-[0_0_24px_rgba(236,72,153,0.75)]" />
          </div>
        )}

        <div className="mt-10 h-1 w-48 overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#A78BFA] to-[#EC4899] transition-[width] duration-75"
            style={{ width: `${Math.min(100, Math.max(0, ((5200 - remainingMs) / 5200) * 100))}%` }}
          />
        </div>
      </div>
    </div>
  );
}
