import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { AuthUser } from '../shared/protocol';
import { fetchMe } from './lib/api';
import { clearAuthSession, loadAuthSession } from './lib/storage';
import { LandingPage } from './components/LandingPage';
import { LoginPage } from './components/LoginPage';
import { RoomView } from './components/RoomView';

interface RouteState {
  view: 'landing' | 'room';
  roomCode?: string;
  inviteToken?: string;
}

function parseLocation(): RouteState {
  const path = window.location.pathname;
  const match = path.match(/^\/room\/([A-Za-z0-9]{6})\/?$/i);
  if (match) {
    const params = new URLSearchParams(window.location.search);
    const inviteToken = params.get('t') ?? undefined;
    return {
      view: 'room',
      roomCode: match[1].toUpperCase(),
      inviteToken,
    };
  }
  return { view: 'landing' };
}

export function App() {
  const [route, setRoute] = useState<RouteState>(() => parseLocation());
  const [user, setUser] = useState<AuthUser | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [landingError, setLandingError] = useState<string | null>(null);

  // Verify existing auth session on startup
  useEffect(() => {
    let cancelled = false;
    const verify = async () => {
      const stored = loadAuthSession();
      if (!stored) {
        if (!cancelled) setCheckingAuth(false);
        return;
      }
      try {
        const verifiedUser = await fetchMe(stored.token);
        if (!cancelled) setUser(verifiedUser);
      } catch {
        clearAuthSession();
        if (!cancelled) setUser(null);
      } finally {
        if (!cancelled) setCheckingAuth(false);
      }
    };
    void verify();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onPopState = () => setRoute(parseLocation());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const enterRoom = useCallback((code: string, inviteToken?: string) => {
    const upper = code.toUpperCase();
    const targetUrl = inviteToken ? `/room/${upper}?t=${encodeURIComponent(inviteToken)}` : `/room/${upper}`;
    window.history.pushState({}, '', targetUrl);
    setLandingError(null);
    setRoute({ view: 'room', roomCode: upper, inviteToken });
  }, []);

  const exitHome = useCallback((errorMessage?: string) => {
    window.history.pushState({}, '', '/');
    setLandingError(errorMessage ?? null);
    setRoute({ view: 'landing' });
  }, []);

  const handleSignOut = useCallback(() => {
    clearAuthSession();
    setUser(null);
    setLandingError(null);
    window.history.pushState({}, '', '/');
    setRoute({ view: 'landing' });
  }, []);

  if (checkingAuth) {
    return (
      <div className="cinema-ambient-bg flex min-h-screen items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-[#A78BFA]" />
      </div>
    );
  }

  // Always show Login screen first if not signed in
  if (!user) {
    const notice =
      route.view === 'room' && route.roomCode
        ? `Sign in to join room ${route.roomCode}.`
        : null;
    return <LoginPage onSuccess={(u) => setUser(u)} notice={notice} />;
  }

  if (route.view === 'room' && route.roomCode) {
    return (
      <RoomView
        key={route.roomCode}
        roomCode={route.roomCode}
        urlInviteToken={route.inviteToken}
        onExitHome={exitHome}
      />
    );
  }

  return (
    <LandingPage
      user={user}
      onEnterRoom={enterRoom}
      onSignOut={handleSignOut}
      initialError={landingError}
    />
  );
}
