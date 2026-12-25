import { useCallback, useEffect, useState } from 'react';
import { LandingPage } from './components/LandingPage';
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
  const [landingError, setLandingError] = useState<string | null>(null);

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

  return <LandingPage onEnterRoom={enterRoom} initialError={landingError} />;
}
