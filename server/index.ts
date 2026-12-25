import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import compression from 'compression';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { Server as SocketIOServer } from 'socket.io';
import {
  joinRoomRequestSchema,
  loginRequestSchema,
  roomCodeSchema,
  type CreateRoomResponse,
  type JoinRoomResponse,
  type LoginResponse,
} from '../shared/protocol.js';
import {
  authenticateCredentials,
  createAuthToken,
  requireAuth,
  requireHost,
  type AuthedRequest,
} from './auth.js';
import { config } from './config.js';
import { logger } from './logger.js';
import { RoomManager } from './roomManager.js';
import { registerSocketHandlers } from './socketHandlers.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// In compiled output: dist/server/server/index.js -> dist/client is ../../client
// In dev (tsx): server/index.ts -> dist/client is ../dist/client
const clientDistCandidates = [
  path.resolve(__dirname, '../../client'),
  path.resolve(__dirname, '../dist/client'),
];
const clientDistPath =
  clientDistCandidates.find((candidate) => fs.existsSync(path.join(candidate, 'index.html'))) ??
  clientDistCandidates[0];

const app = express();
const server = http.createServer(app);

// Trust Render's reverse proxy for accurate client IPs & HTTPS detection
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        mediaSrc: ["'self'", 'blob:', 'https:', 'http:'],
        connectSrc: ["'self'", 'ws:', 'wss:'],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        upgradeInsecureRequests: config.isProduction ? [] : null,
      },
    },
    crossOriginEmbedderPolicy: false,
  }),
);

app.use(compression());
app.use(express.json({ limit: '16kb' }));

// Global API rate limiter
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down a moment.' },
});

const createRoomLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many rooms created recently. Please try again in a few minutes.' },
});

const roomManager = new RoomManager();

const io = new SocketIOServer(server, {
  cors: config.corsOrigins.length
    ? {
        origin: config.corsOrigins,
        methods: ['GET', 'POST'],
        credentials: false,
      }
    : undefined,
  transports: ['websocket', 'polling'],
  pingInterval: 20_000,
  pingTimeout: 20_000,
  maxHttpBufferSize: 32 * 1024, // 32 KB — never transmit video files over Socket.IO
});

roomManager.startCleanupLoop((expiredCode) => {
  io.to(expiredCode).emit('room:expired', {
    message: 'This cinema room has expired due to inactivity.',
  });
  io.in(expiredCode).disconnectSockets(true);
});

const stopHeartbeat = registerSocketHandlers(io, roomManager);

// Health endpoint for Render
app.get('/health', (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'ok',
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please wait a few minutes.' },
});

// Login endpoint
app.post('/api/auth/login', loginLimiter, (req: Request, res: Response) => {
  const parsed = loginRequestSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid login details.' });
    return;
  }

  const user = authenticateCredentials(parsed.data.email, parsed.data.password);
  if (!user) {
    res.status(401).json({ error: 'Incorrect email or password.' });
    return;
  }

  const payload: LoginResponse = {
    token: createAuthToken(user),
    user,
  };
  res.status(200).json(payload);
});

// Verify current session token
app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
  res.status(200).json({ user: req.user });
});

// Create a new private movie room (Waiz = host only)
app.post('/api/rooms', createRoomLimiter, requireHost, (_req: AuthedRequest, res: Response) => {
  const { room, hostToken } = roomManager.createRoom();
  const payload: CreateRoomResponse = {
    code: room.code,
    inviteToken: room.inviteToken,
    invitePath: `/room/${room.code}?t=${room.inviteToken}`,
    role: 'host',
    name: room.host.name,
    sessionToken: hostToken,
    expiresAt: room.expiresAt,
  };
  res.status(201).json(payload);
});

// Join or reconnect to an existing private movie room (authenticated users only)
app.post('/api/rooms/:code/join', apiLimiter, requireAuth, (req: AuthedRequest, res: Response) => {
  const codeParsed = roomCodeSchema.safeParse(req.params.code);
  if (!codeParsed.success) {
    res.status(400).json({ error: 'Please enter a valid 6-character room code.' });
    return;
  }

  const bodyParsed = joinRoomRequestSchema.safeParse(req.body ?? {});
  if (!bodyParsed.success) {
    res.status(400).json({ error: 'Invalid room join request.' });
    return;
  }

  const result = roomManager.joinRoom(codeParsed.data, {
    inviteToken: bodyParsed.data.inviteToken,
    sessionToken: bodyParsed.data.sessionToken,
  });

  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }

  const response: JoinRoomResponse = {
    code: result.room.code,
    role: result.role,
    name: result.role === 'host' ? result.room.host.name : result.room.guest!.name,
    sessionToken: result.sessionToken,
    inviteToken: result.role === 'host' ? result.inviteToken : undefined,
    expiresAt: result.room.expiresAt,
  };

  res.status(200).json(response);
});

// Block unknown API routes cleanly
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Serve static compiled React frontend
if (fs.existsSync(clientDistPath)) {
  app.use(
    express.static(clientDistPath, {
      maxAge: config.isProduction ? '7d' : 0,
      index: false,
    }),
  );

  // SPA fallback for /room/:code etc.
  app.get('/{*splat}', (_req: Request, res: Response) => {
    res.sendFile(path.join(clientDistPath, 'index.html'));
  });
} else {
  app.get('/', (_req: Request, res: Response) => {
    res
      .status(200)
      .send('Our Little Cinema server is running. Build the frontend with `npm run build` to serve the UI.');
  });
}

// Centralized safe error handler
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  logger.error('Unhandled HTTP error', { error: err.message });
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

server.listen(config.port, config.host, () => {
  logger.info('Our Little Cinema server listening', {
    url: `http://${config.host}:${config.port}`,
    env: config.nodeEnv,
    servingClient: fs.existsSync(clientDistPath),
  });
});

// Graceful shutdown for Render
let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info('Graceful shutdown initiated', { signal });

  stopHeartbeat();
  roomManager.stopCleanupLoop();

  io.close(() => {
    server.close(() => {
      logger.info('Server closed cleanly');
      process.exit(0);
    });
  });

  setTimeout(() => {
    logger.warn('Force exiting after shutdown timeout');
    process.exit(1);
  }, 8000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
