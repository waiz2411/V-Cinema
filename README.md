# Our Little Cinema — W&A

> *Two screens. One movie. Together.*  
> A private, real-time synchronized watch-party web application built for **Waiz** and **Amsa**.

---

## Features

- **Private rooms for two** — No accounts required. Cryptographically random 6-character room codes, unguessable invitation tokens (`?t=...`), and per-participant session tokens so a third person can never enter.
- **Zero video uploads** — Both laptops select their local copy of the movie independently. Only metadata and a local **Web Crypto API SHA-256 fingerprint** are compared on the server.
- **Smart large-file fingerprinting** — Files up to 250 MB are hashed in full; larger movies use a deterministic composite SHA-256 across file size and four 16 MB slices so 4K/full-length MP4s verify quickly without running out of browser memory.
- **Synchronized `3... 2... 1... TOGETHER! ❤️` countdown** — Uses an NTP-style server-clock offset (`performance.now()` + rolling median of lowest-RTT samples) so both video players launch on the same scheduled server timestamp. Replayable anytime.
- **Authoritative real-time sync engine** — Play, pause, seek, playback speed (`0.5×`–`2×`), buffering awareness, event deduplication, sync locks, and periodic ~2s heartbeats with gradual playback-rate drift correction (`0.3s`–`1.0s`) and hard seek only when drift exceeds `1.0s`.
- **Custom cinematic video player** — Auto-hiding controls, seek bar with buffering indicator, independent local volume/mute, fullscreen, Picture-in-Picture, and keyboard shortcuts (`Space`, `←`, `→`, `↑`, `↓`, `M`, `F`).
- **Reactions & quick messages** — Floating emojis (`❤️`, `😂`, `😭`, `😮`, `🔥`) and lightweight quick notes.
- **Automatic reconnection** — Survives browser refreshes and temporary Wi-Fi drops, restoring identity, permissions, and playback sync.
- **Single-service production architecture** — One Node.js/Express server serves the compiled React frontend, REST API, `/health`, and Socket.IO WebSocket connections on the same origin.

---

## Project Structure

```
├── shared/
│   └── protocol.ts          # Shared TypeScript types, Zod schemas, sync constants
├── server/
│   ├── config.ts            # Environment variable configuration
│   ├── logger.ts            # Structured production logger
│   ├── roomManager.ts       # In-memory rooms, tokens, expiry, authoritative playback
│   ├── socketHandlers.ts    # Socket.IO auth, clock sync, countdown, playback events
│   └── index.ts             # Express + Helmet + rate limiting + static SPA + graceful shutdown
├── src/
│   ├── lib/
│   │   ├── api.ts           # Room creation & join client
│   │   ├── fileHash.ts      # Local SHA-256 fingerprinting & codec check
│   │   ├── format.ts        # Time, size, hash & invite-link helpers
│   │   └── storage.ts       # Safe localStorage session persistence
│   ├── hooks/
│   │   ├── useCinemaSocket.ts # Socket.IO lifecycle & clock offset sync
│   │   └── useVideoSync.ts    # Drift correction, rate nudging, locks & dedup
│   └── components/
│       ├── BrandMark.tsx      # W&A branding & dual-screen illustration
│       ├── LandingPage.tsx    # Hero, Enter Our Cinema, Create / Join modals
│       ├── MovieSelector.tsx  # Drag & drop, SHA-256 verification, readiness
│       ├── CountdownOverlay.tsx # Server-synced 3… 2… 1… TOGETHER! ❤️
│       ├── VideoPlayer.tsx    # Custom HTML5 movie player & shortcuts
│       ├── ReactionsLayer.tsx # Floating emojis & quick message toast
│       ├── RoomSidebar.tsx    # Status, sync indicator, invite link, reactions
│       └── RoomView.tsx       # Room orchestration
├── render.yaml              # Render Blueprint configuration
├── .env.example             # Environment variable template
└── package.json
```

---

## Local Development

Requirements: **Node.js 20+** and **npm**.

```bash
npm install
npm run dev
```

- Frontend (Vite): `http://localhost:5173` (proxies `/api`, `/health`, and `/socket.io` to port `3001`)
- Backend (Express + Socket.IO): `http://localhost:3001`

### Production Build & Local Run

```bash
npm run typecheck
npm run build
npm start
```

The production server listens on `0.0.0.0:$PORT` (default `3001`) and serves the compiled React app from `dist/client`.

---

## Deploying to Render

This repository includes a ready-to-use `render.yaml` Blueprint for a **single Node.js Web Service**.

### Option A: Render Blueprint (Recommended)
1. Push this project to a private GitHub or GitLab repository.
2. In Render, go to **New → Blueprint** and select the repository.
3. Render automatically reads `render.yaml`:
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/health`
4. Deploy. Once live, your permanent URL (e.g. `https://our-little-cinema.onrender.com`) is ready for every movie night.

### Option B: Manual Web Service
- **Runtime:** Node
- **Build Command:** `npm install && npm run build`
- **Start Command:** `npm start`
- **Health Check Path:** `/health`
- **Environment Variables:**
  - `NODE_ENV=production`
  - `ROOM_IDLE_TIMEOUT_MINUTES=180`
  - `ROOM_EMPTY_TIMEOUT_MINUTES=30`
  - `LOG_LEVEL=info`
  - `CORS_ORIGINS=` *(leave blank for single-service same-origin deployment)*

### Important Hosting Notes
- **In-memory rooms:** This initial version intentionally requires **no database**. Active rooms live in server memory and expire automatically after inactivity (`ROOM_IDLE_TIMEOUT_MINUTES`) or when both participants leave (`ROOM_EMPTY_TIMEOUT_MINUTES`). **Server restarts or redeploys clear active rooms**, while your permanent Render URL remains available for creating new rooms anytime.
- **Free instance spin-down:** Render's **Free** tier spins down after ~15 minutes of inactivity and takes tens of seconds to wake up, which can also drop WebSocket connections during quiet pauses. For reliable, uninterrupted movie nights, an **always-on paid plan (such as Starter)** is strongly recommended (configured in `render.yaml`).

---

## Security Highlights

- **Helmet** HTTP security headers with a tailored Content Security Policy (`media-src 'self' blob:` for local file playback).
- **Rate limiting** on API routes, room creation, and Socket.IO event floods.
- **Zod validation** on every REST request and Socket.IO payload.
- **Unguessable tokens** using Node's `crypto.randomBytes` and constant-time comparisons (`crypto.timingSafeEqual`).
- **32 KB Socket.IO max payload** so video data can never be transmitted through the server.
- **No public room listing** and strict 2-participant cap.

---

## Pre-Movie-Night Testing Checklist

Before your first movie night, run through these quick checks on two separate browser sessions or both laptops:

1. **Create & Join:** Waiz clicks *Enter Our Cinema → Create a Movie Room* and sends the copied invite link to Amsa. Amsa opens it and joins automatically.
2. **Movie Verification:** Select two different files first to confirm the mismatch banner appears, then both pick the identical MP4 (H.264 + AAC) file and confirm both show **Ready ❤️**.
3. **Countdown & Launch:** Both click **I'm Ready** and verify `3... 2... 1... TOGETHER! ❤️` launches both videos together.
4. **Controls & Sync:** Test play, pause, forward/rewind 10s, seek bar drag, and playback speed (`1.25×` / `1×`) from both sides. Confirm local volume stays independent on each laptop.
5. **Reactions & Refresh:** Send a quick reaction (`❤️`) and message (*"Wait for me!"*), then refresh one browser tab and confirm it reconnects cleanly without losing the room.
6. **Privacy Check:** Open the invite link in a third incognito window and confirm it is rejected.
7. **Extended Run:** Before movie night, leave a test video playing on both laptops for 15 minutes over Wi-Fi to confirm drift stays minimal.

Enjoy your movie nights, Waiz & Amsa! ❤️
