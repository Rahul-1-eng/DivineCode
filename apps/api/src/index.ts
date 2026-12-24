import {configureCatalogStore} from './modules/external-sync/codeforcesCatalog';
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
import { socketAccount } from './modules/auth/socketIdentity';
import { setupContestSockets } from './modules/contests/contestSocketService';
import { setupDuelSockets } from './modules/duel/duelSocketService';
import { upsertGoogleUser } from './storage';
import { loginUser } from './modules/auth/authService';
import { banGuard } from './modules/moderation/banGuard';
import { activityMonitor } from './modules/moderation/activityMonitor';
import { createHealthRouter } from './routes/healthRoutes';
import { getJudgeQueue } from './queues/queues';
import { canJoinSubmissionRoom } from './modules/judge/submissionRoomAccess';
import { getSigningSecret } from './config/signingSecret';

declare global {
  namespace Express {
    interface Request {
      user?: jwt.JwtPayload | string;
    }
  }
}

const app = express();
getSigningSecret();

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
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.vary('Origin');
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

app.disable('x-powered-by');
// Public compatibility check. Never include secrets or dependency diagnostics.
app.get('/api/v2/release',(_req,res)=>{
  const sha=process.env.RENDER_GIT_COMMIT||process.env.GIT_COMMIT;
  res.set('Cache-Control','no-store').json({
    app:'DivineCode', contract:7, revision:/^[0-9a-f]{7,40}$/i.test(sha||'')?sha.slice(0,8):null,
    features:['training','project','resume','results','interview','incident','practice-grading','home-summary']
  });
});
app.use('/api/v2/resume', express.json({limit:'96kb'}));
app.use('/api/v2/question-image', express.json({limit:'600kb'}));
app.use(['/api/v2/problems/:id/generate-ai-testcases','/api/v2/problems/:id/preview-ai-testcases'], express.json({limit:'96kb'}));
app.use('/api/v2/submissions/online-practice', express.json({limit:'1mb'}));
app.use(express.json({ limit: '10mb' }));

app.use(async (req: Request, res: Response, next: NextFunction) => {
  delete req.headers['x-user-email'];
  delete req.headers['x-user-id'];
  delete req.headers['x-user-name'];
  const authHeader = req.headers.authorization;
  if (!authHeader) return next();
  let claims: jwt.JwtPayload;
  try {
    if (!authHeader.startsWith('Bearer ')) throw new Error('Invalid auth scheme');
    claims = jwt.verify(authHeader.slice(7), getSigningSecret(), { algorithms: ['HS256'] }) as jwt.JwtPayload;
    if (typeof claims.email !== 'string' || claims.email.trim().toLowerCase()==='recruiter@divinecode.local' || claims.purpose) throw new Error('Invalid identity');
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
  }
  try {
    const account = await prisma.user.findUnique({ where: { email: claims.email.trim().toLowerCase() }, select: { id: true, email: true, name: true, role: true, bannedUntil: true } });
    if (!account || (claims.id && claims.id !== account.id)) return res.status(401).json({ error: 'Account could not be verified.' });
    if (account.bannedUntil && account.bannedUntil > new Date()) return res.status(403).json({ error: 'Account access temporarily restricted.' });
    req.user = { id: account.id, email: account.email, name: account.name, role: account.role };
    req.headers['x-user-email'] = account.email;
  } catch { return res.status(503).json({ error: 'Account verification temporarily unavailable.' }); }
  next();
});

app.use('/api/v2/ai', aiLimiter);
app.use('/api/v2/question-image', aiLimiter);
const authLimiter = rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: true, legacyHeaders: false });
app.use('/api/v2/auth', authLimiter);
app.use('/api/auth/login', authLimiter);
const executionLimiter = rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: true, legacyHeaders: false });
app.use(['/api/v2/execute', '/api/v2/submissions/run-samples', '/api/v2/submissions/execute-raw', '/api/v2/submissions/online-practice'], executionLimiter);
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
configureCatalogStore(pubClient);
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

  socket.on('refresh-auth', (token: unknown) => {
    try {
      if (typeof token !== 'string') throw new Error('Missing token');
      const previous = jwt.verify(socket.handshake.auth?.token, getSigningSecret(), { algorithms: ['HS256'], ignoreExpiration: true }) as jwt.JwtPayload;
      const next = jwt.verify(token, getSigningSecret(), { algorithms: ['HS256'] }) as jwt.JwtPayload;
      if (previous.purpose || next.purpose || typeof next.email !== 'string' || previous.email !== next.email) throw new Error('Identity changed');
      socket.handshake.auth.token = token;
    } catch { socket.disconnect(true); }
  });

  // Account Notifications Room
  socket.on('join-personal-notifications', async () => {
    const account = await socketAccount(socket);
    if (account) await socket.join(`user:${account.email}`);
  });

  // Collaborative Coding Workspace Room
  socket.on('join-workspace', async (problemId: string) => {
    const account = await socketAccount(socket);
    if (account && typeof problemId === 'string' && problemId.length <= 128) await socket.join(`workspace:${account.id}:${problemId}`);
  });

  // Broadcast code updates to all peers in the room except the sender
  socket.on('local-code-update', async (data: { roomId: string; code: string }) => {
    const account = await socketAccount(socket);
    if (!account || typeof data?.roomId !== 'string' || typeof data.code !== 'string' || data.code.length > 100000) return;
    const room = `workspace:${account.id}:${data.roomId}`;
    if (socket.rooms.has(room)) socket.to(room).emit('remote-code-update', data.code);
  });

  socket.on('joinSubmission', async (submissionId: unknown) => {
    if (process.env.SUBMISSION_SOCKET_EVENTS_ENABLED !== 'true') return;
    if (typeof submissionId !== 'string' || submissionId.length < 1 || submissionId.length > 128) return;

    const identity = await socketAccount(socket);
    if (!identity) return;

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
        id: identity.id,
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
setupContestSockets(io);
mountV2Routes(app, io);

app.use('/uploads', express.static(path.join(process.cwd(), 'public', 'uploads')));
app.get('/', (_req: Request, res: Response) => res.json({ status: 'ok', app: 'DivineCode API V2' }));

app.post('/api/auth/google', async (req: Request, res: Response) => { 
  try { 
    const assertion = String(req.headers['x-google-assertion'] || '');
    const claims = jwt.verify(assertion, getSigningSecret(), { algorithms: ['HS256'], audience: 'divinecode-google-sync', issuer: 'divinecode-web' }) as jwt.JwtPayload;
    if (claims.purpose !== 'google-sync' || typeof claims.email !== 'string') return res.status(401).json({ error: 'Unauthorized' });
    const user = await upsertGoogleUser({ email: claims.email, name: claims.name, avatar: claims.avatar });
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

app.use('/api',(_req,res)=>res.status(404).json({
  code:'UNKNOWN_API_ROUTE',error:'This API route is unavailable. Check that the web app and API use the same release.'
}));
app.use((err:any,_req:Request,res:Response,next:NextFunction)=>{
  if(res.headersSent)return next(err);
  if(err?.type==='entity.too.large')return res.status(413).json({error:'Request too large. Reduce the file or text size.'});
  if(err?.type==='entity.parse.failed')return res.status(400).json({error:'The request body was invalid.'});
  return res.status(500).json({error:'The service could not finish this request. Please retry.'});
});

const PORT = Number(process.env.PORT) || 4000;
server.listen(PORT, () => console.log(`🚀 DivineCode API online at ${PORT} (Redis-Synced Distributed Sockets Enabled)`));