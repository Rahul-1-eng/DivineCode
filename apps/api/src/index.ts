/**
 * @file index.ts
 * @author Rahul Kumar Sahoo
 * @description Entry point for the DivineCode API server, including auth, CORS, and socket bootstrap.
 */
import './config/env';
import dns from 'dns';
// Some Windows/ISP setups advertise IPv6 routes that silently black-hole —
// Node then hangs on the AAAA record for googleapis hosts before ever trying
// IPv4, which surfaces as 30s+ AI chat timeouts. Prefer IPv4 like curl -4.
dns.setDefaultResultOrder('ipv4first');
import express, { Request, Response, NextFunction } from 'express';
import http from 'http';
import path from 'path';
import { Server } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import Redis from 'ioredis';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { prisma } from './prisma/client';
import { mountV2Routes } from './routes/v2';
import { startQueueWorkers } from './workers/index';
import { setupDuelSockets } from './modules/duel/duelSocketService';
import { upsertGoogleUser } from './storage';
import { loginUser } from './modules/auth/authService';
import { banGuard } from './modules/moderation/banGuard';
import { activityMonitor } from './modules/moderation/activityMonitor';
import { createHealthRouter } from './routes/healthRoutes';
import { getJudgeQueue } from './queues/queues';
import { canJoinSubmissionRoom } from './modules/judge/submissionRoomAccess';

declare global {
  namespace Express {
    interface Request {
      user?: jwt.JwtPayload | string;
    }
  }
}

const app = express();

// Render/Vercel sit behind a reverse proxy; without this express-rate-limit v7
// rejects requests carrying X-Forwarded-For and every client shares one IP bucket.
app.set('trust proxy', 1);

const defaultOrigins = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'https://divine-code-web.vercel.app',
  'https://divinecode-xbfb.onrender.com'
];

const allowedOrigins = Array.from(new Set([
  ...(process.env.CLIENT_ORIGIN ? [process.env.CLIENT_ORIGIN] : []),
  ...(process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',').map((value) => value.trim()).filter(Boolean) : []),
  ...defaultOrigins
]));

const aiLimiter = rateLimit({
  windowMs: 60 * 1000, 
  max: 15, 
  message: { error: 'Too many AI requests from this IP, please try again after a minute.' },
  standardHeaders: true,
  legacyHeaders: false,
});

app.use((req: Request, res: Response, next: NextFunction) => {
  console.log(`📡 [${req.method}] ${req.url} - Origin: ${req.headers.origin}`);
  const origin = req.headers.origin;
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  } else if (!origin) {
    res.setHeader('Access-Control-Allow-Origin', allowedOrigins[0]);
  } else {
    res.setHeader('Access-Control-Allow-Origin', allowedOrigins[0]);
  }
  
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS, PATCH');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-user-email, x-user-name, x-worker-secret, x-user-id');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }
  next();
});

app.use(express.json({ limit: '10mb' }));

app.use((req: Request, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    try {
      const signingSecret = process.env.NEXTAUTH_SECRET || 'divinecode-local-dev-secret';
      const decoded = jwt.verify(token, signingSecret) as jwt.JwtPayload;
      req.user = decoded; 
      req.headers['x-user-email'] = decoded.email;
      // ...
    } catch (err) {
      console.error('❌ [AUTH] Token verification failed:', err);
    }
  }
  next();
});

app.use('/api/v2/ai', aiLimiter);
app.use('/api/v2/interview/*/mock', aiLimiter);

// Live telemetry for the admin Monitoring tab: every authenticated request
// updates presence and meaningful actions land in the activity feed.
app.use('/api', activityMonitor());

// Blocked accounts: every mutating /api request is rejected while a ban is
// active. Reads stay open so the user can see why they were blocked.
app.use('/api', banGuard());

const server = http.createServer(app);

const io = new Server(server, { 
  cors: { origin: allowedOrigins, methods: ['GET', 'POST'], credentials: true } 
});

const pubClient = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');
const subClient = pubClient.duplicate();
io.adapter(createAdapter(pubClient, subClient));

app.use(createHealthRouter({
  database: async () => { await prisma.$queryRaw`SELECT 1`; },
  redis: async () => { await pubClient.ping(); },
  queue: async () => {
    const counts = await getJudgeQueue().getJobCounts('waiting', 'active', 'delayed', 'failed');
    return {
      waiting: counts.waiting || 0,
      active: counts.active || 0,
      delayed: counts.delayed || 0,
      failed: counts.failed || 0
    };
  }
}, process.env.HEALTH_ENDPOINT_ENABLED !== 'false'));

app.set('io', io);

// DivineLive viewer presence — a viewer is just a socket in the live:<id>
// room. Count is re-broadcast on every join/leave/disconnect; peakViewers is
// bumped in the DB only when the count actually beats the previous peak.
async function broadcastLiveViewers(roomId: string) {
  try {
    const sockets = await io.in(`live:${roomId}`).fetchSockets();
    const count = sockets.length;
    io.to(`live:${roomId}`).emit('live-viewer-count', { roomId, count });
    await prisma.liveRoom.updateMany({
      where: { id: roomId, peakViewers: { lt: count } },
      data: { peakViewers: count }
    });
  } catch (err: any) {
    console.warn('[DivineLive viewers]', err?.message);
  }
}

// Enhanced WebSocket Pipeline for Multiplayer Coding Rooms
io.on('connection', (socket) => {

  // Account Notifications Room
  socket.on('join-personal-notifications', (email: string) => {
    socket.join(`user:${email}`);
  });

  // Collaborative Coding Workspace Room
  socket.on('join-workspace', (problemId: string) => {
    socket.join(`workspace:${problemId}`);
  });

  // Broadcast code updates to all peers in the room except the sender
  socket.on('local-code-update', (data: { roomId: string; code: string }) => {
    socket.to(`workspace:${data.roomId}`).emit('remote-code-update', data.code);
  });

  socket.on('joinSubmission', async (submissionId: unknown) => {
    if (process.env.SUBMISSION_SOCKET_EVENTS_ENABLED !== 'true') return;
    if (typeof submissionId !== 'string' || submissionId.length < 1 || submissionId.length > 128) return;

    const token = socket.handshake.auth?.token;
    if (typeof token !== 'string' || !token) return;
    let identity: jwt.JwtPayload;
    try {
      identity = jwt.verify(
        token,
        process.env.NEXTAUTH_SECRET || 'divinecode-local-dev-secret'
      ) as jwt.JwtPayload;
    } catch {
      return;
    }

    try {
      const submission = await prisma.submission.findUnique({
        where: { id: submissionId },
        select: {
          id: true,
          userId: true,
          status: true,
          user: { select: { email: true } }
        }
      });
      if (!submission || !canJoinSubmissionRoom({
        id: typeof identity.id === 'string' ? identity.id : typeof identity.sub === 'string' ? identity.sub : undefined,
        email: typeof identity.email === 'string' ? identity.email : undefined
      }, {
        userId: submission.userId,
        email: submission.user?.email || null
      })) return;

      await socket.join(`submission:${submission.id}`);
      if (submission.status === 'FINISHED' || submission.status === 'FAILED') {
        socket.emit('submission:judged', submission);
      }
    } catch (error) {
      console.error('[Submission socket] Could not join submission room:', error);
    }
  });

  // DivineLive rooms
  socket.on('join-live-room', (roomId: string) => {
    if (!roomId || typeof roomId !== 'string') return;
    socket.join(`live:${roomId}`);
    broadcastLiveViewers(roomId);
  });

  socket.on('leave-live-room', (roomId: string) => {
    if (!roomId || typeof roomId !== 'string') return;
    socket.leave(`live:${roomId}`);
    broadcastLiveViewers(roomId);
  });

  socket.on('disconnecting', () => {
    for (const room of socket.rooms) {
      if (room.startsWith('live:')) {
        const roomId = room.slice(5);
        // Recount after this socket has actually left the room
        setImmediate(() => broadcastLiveViewers(roomId));
      }
    }
  });

});

startQueueWorkers(io);
setupDuelSockets(io);
mountV2Routes(app, io);

app.use('/uploads', express.static(path.join(process.cwd(), 'public', 'uploads')));
app.get('/', (_req: Request, res: Response) => res.json({ status: 'ok', app: 'DivineCode API V2' }));

app.post('/api/auth/google', async (req: Request, res: Response) => { 
  try { 
    const user = await upsertGoogleUser(req.body); 
    res.json({ ok: true, user }); 
  } catch (e) { 
    res.status(400).json({ ok: false, error: 'Auth failed' }); 
  } 
});

app.post('/api/auth/login', async (req: Request, res: Response) => {
  try {
    const result = await loginUser(req.body);
    return res.json(result);
  } catch (err: unknown) {
    // Surface the ban message so blocked users know why they can't sign in;
    // wrong-credential errors stay generic.
    const message = err instanceof Error && err.message.startsWith('This account is blocked')
      ? err.message
      : 'Invalid username or password.';
    return res.status(401).json({ error: message });
  }
});

const PORT = Number(process.env.PORT) || 4000;
server.listen(PORT, () => console.log(`🚀 DivineCode API online at ${PORT} (Redis-Synced Distributed Sockets Enabled)`));