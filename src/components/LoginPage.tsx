import { useState } from 'react';
import { Eye, EyeOff, Loader2, Lock } from 'lucide-react';
import type { AuthUser } from '../../shared/protocol';
import { login } from '../lib/api';
import { saveAuthSession } from '../lib/storage';
import { BrandMark } from './BrandMark';

interface LoginPageProps {
  onSuccess: (user: AuthUser) => void;
  notice?: string | null;
}

export function LoginPage({ onSuccess, notice }: LoginPageProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await login(email.trim(), password);
      saveAuthSession({ token: res.token, user: res.user });
      onSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="cinema-ambient-bg relative flex min-h-screen flex-col items-center justify-center px-6 py-12">
      <div className="mb-8">
        <BrandMark />
      </div>

      <div className="cinema-card animate-slide-in-fade w-full max-w-sm rounded-3xl p-7 shadow-2xl">
        <div className="flex items-center gap-2 text-xs font-medium text-[#A1A1AA]">
          <Lock className="h-3.5 w-3.5 text-[#A78BFA]" />
          <span>Sign in to continue</span>
        </div>

        <h1 className="mt-2 text-xl font-semibold text-white">Welcome back</h1>

        {notice && (
          <div className="mt-4 rounded-xl border border-[#A78BFA]/30 bg-[#A78BFA]/10 px-3.5 py-2.5 text-xs text-[#DDD6FE]">
            {notice}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="login-email" className="mb-1.5 block text-xs font-medium text-white/85">
              Gmail
            </label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@gmail.com"
              className="w-full rounded-xl border border-white/10 bg-[#09090F]/80 px-3.5 py-2.5 text-sm text-white placeholder-[#A1A1AA]/50 outline-none transition-colors focus:border-[#A78BFA]/60"
            />
          </div>

          <div>
            <label htmlFor="login-password" className="mb-1.5 block text-xs font-medium text-white/85">
              Password
            </label>
            <div className="relative">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full rounded-xl border border-white/10 bg-[#09090F]/80 px-3.5 py-2.5 pr-10 text-sm text-white placeholder-[#A1A1AA]/50 outline-none transition-colors focus:border-[#A78BFA]/60"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer rounded-lg p-1 text-[#A1A1AA] hover:text-white"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error && (
            <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading || !email.trim() || !password}
            className="cinema-btn-primary inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Signing in...</span>
              </>
            ) : (
              <span>Sign In</span>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
