import {setupDistributedDuels} from './distributedDuel';
/**
 * @file duelSocketService.ts
 * @author Rahul Kumar Sahoo
 * @description Live duel matchmaking, gameplay state, and result persistence for the platform.
 */
import { Server, Socket } from 'socket.io';
import { randomBytes } from 'crypto';
import { z } from 'zod';
import { prisma } from '../../prisma/client';
import { normalizeDuelDisplayName, verifyDuelSocketIdentity } from './duelSocketIdentity';
import { calculateDuelEloChanges } from '../ratings/duelElo';

type Player = { id: string; userId?: string; name: string; email?: string; socket: Socket; score: number; attempts: number; rating: number; reconnectTimeout?: NodeJS.Timeout };
type QueuedPlayer = Player & { queuedAt: number };
type DuelState = {
  roomId: string;
  players: Player[];
  questions: any[];
  currentQuestionIndex: number;
  finished: boolean;
  questionStartTime: number;
  startedAt: Date;
  resultSavePromise?: Promise<void>;
  timeoutId?: NodeJS.Timeout;
};

const matchmakingPayloadSchema = z.object({
  name: z.string().max(64).optional()
}).passthrough();
const customMatchPayloadSchema = matchmakingPayloadSchema.extend({
  questionIds: z.array(z.string().min(1).max(128)).length(7).optional()
    .refine((ids) => !ids || new Set(ids).size === ids.length)
});
const joinCustomPayloadSchema = matchmakingPayloadSchema.extend({
  roomCode: z.string().trim().length(6)
});
const resumePayloadSchema = z.object({ roomId: z.string().min(1).max(128) });

export function setupDuelSockets(io: Server) {
  let matchmakingQueue: QueuedPlayer[] = [];
  const customWaitingRooms = new Map<string, { host: Player, customQuestionIds?: string[], joining: boolean }>();
  const activeRooms = new Map<string, DuelState>();
  const resolvingPlayers = new Set<string>();
  let matchmakingInProgress = false;

  async function resolveAccount(identity: { id?: string; email?: string }) {
    const userById = identity.id
      ? await prisma.user.findUnique({
        where: { id: identity.id },
        select: { id: true, email: true, username: true, name: true, duelRating: true }
      })
      : null;
    return userById || (identity.email
      ? await prisma.user.findUnique({
        where: { email: identity.email },
        select: { id: true, email: true, username: true, name: true, duelRating: true }
      })
      : null);
  }

  async function resolvePlayer(socket: Socket, requestedName: unknown): Promise<Player> {
    const identity = verifyDuelSocketIdentity(socket.handshake.auth?.token);
    const fallbackName = `Player-${socket.id.slice(0, 4)}`;
    if (!identity) {
      return {
        id: socket.id,
        name: normalizeDuelDisplayName(requestedName, fallbackName),
        socket,
        score: 0,
        attempts: 0,
        rating: 1200
      };
    }

    const user = await resolveAccount(identity);
    if (!user) throw new Error('Duel account could not be verified. Sign in again and retry.');

    return {
      id: socket.id,
      userId: user.id,
      email: user.email,
      name: normalizeDuelDisplayName(user.name || user.username, fallbackName),
      socket,
      score: 0,
      attempts: 0,
      rating: user.duelRating || 1200
    };
  }

  if(process.env.DUEL_DISTRIBUTED_ENABLED==='true'){
    return setupDistributedDuels(io,resolvePlayer,room=>saveDuelResults({
      roomId:room.roomId,startedAt:new Date(room.started),players:room.players
    }));
  }

  setInterval(async () => {
    matchmakingQueue = matchmakingQueue.filter((player) => player.socket.connected);
    if (matchmakingInProgress || matchmakingQueue.length < 2) return;
    matchmakingInProgress = true;

    try {
    const now = Date.now();
    matchmakingQueue.sort((a, b) => a.queuedAt - b.queuedAt);

    for (let i = 0; i < matchmakingQueue.length; i++) {
      const p1 = matchmakingQueue[i];
      if (!p1) continue;

      const waitTimeSecs = (now - p1.queuedAt) / 1000;
      const acceptableDelta = Math.max(100, waitTimeSecs * 50);

      for (let j = i + 1; j < matchmakingQueue.length; j++) {
        const p2 = matchmakingQueue[j];
        if (!p2) continue;

        const ratingDelta = Math.abs(p1.rating - p2.rating);
        
        if (ratingDelta <= acceptableDelta) {
          matchmakingQueue.splice(j, 1);
          matchmakingQueue.splice(i, 1);
          i--; 
          
          await initializeMatch(p1, p2);
          break;
        }
      }
    }
    } finally {
      matchmakingInProgress = false;
    }
  }, 2000);

  const emitState = (roomId: string) => {
    const state = activeRooms.get(roomId);
    if (!state) return;

    const currentQ = state.questions[state.currentQuestionIndex];
    const safePlayers = state.players.map(p => ({
      id: p.id,
      name: p.name,
      score: p.score,
      attempts: p.attempts,
      online: p.socket.connected
    }));

    io.to(roomId).emit('duel:state', {
      roomId: state.roomId,
      players: safePlayers,
      question: state.finished ? null : {
        id: currentQ.id,
        number: state.currentQuestionIndex + 1,
        total: state.questions.length,
        concept: currentQ.track?.title || 'General',
        question: currentQ.prompt,
        options: currentQ.options
      },
      finished: state.finished
    });
  };

  // Enforce a server-side timeout so duels cannot stall indefinitely.
  async function handleQuestionTimeout(roomId: string) {
    const state = activeRooms.get(roomId);
    if (!state || state.finished) return;

    state.currentQuestionIndex++;
    state.players.forEach(p => p.attempts = 0);
    
    if (state.currentQuestionIndex >= state.questions.length) {
      state.finished = true;
      try {
        await saveDuelResults(state);
        if (process.env.DUEL_PERSISTED_RESULTS_ENABLED === 'false' && process.env.DUEL_DISTRIBUTED_ENABLED !== 'true') {
          const cleanup = setTimeout(() => {
            if (activeRooms.get(state.roomId) === state) activeRooms.delete(state.roomId);
          }, 5 * 60 * 1000);
          cleanup.unref();
        }
      } catch (error) {
        console.error(`[Duel] Could not persist results for ${roomId}:`, error);
        io.to(roomId).emit('duel:error', { message: 'Duel results could not be saved yet. Please contact support.' });
      }
    } else {
      state.questionStartTime = Date.now();
      state.timeoutId = setTimeout(() => handleQuestionTimeout(roomId), 21000);
    }
    emitState(roomId);
  }

  async function initializeMatch(p1: Player, p2: Player, customQuestionIds?: string[]) {
    const roomId = `duel_${randomBytes(12).toString('hex')}`;
    p1.socket.join(roomId);
    p2.socket.join(roomId);

    try {
      let selectedQuestions: any[] = [];
      if (customQuestionIds && customQuestionIds.length > 0) {
        const dbQuestions = await prisma.interviewQuestion.findMany({
          where: { id: { in: customQuestionIds }, isApproved: true },
          include: { track: true }
        });
        selectedQuestions = customQuestionIds.map(id => dbQuestions.find(q => q.id === id)).filter(Boolean);
        if (selectedQuestions.length !== 7) throw new Error('One or more selected questions are unavailable.');
      } else {
        const dbQuestions = await prisma.interviewQuestion.findMany({ where: { isApproved: true }, include: { track: true } });
        selectedQuestions = dbQuestions.sort(() => 0.5 - Math.random()).slice(0, 7); 
      }

      if (selectedQuestions.length === 0) throw new Error("No questions available");

      selectedQuestions = selectedQuestions.map((q: any) => ({
        ...q,
        correctIndex: Array.isArray(q.correctIndices) && q.correctIndices.length > 0
          ? q.correctIndices[0]
          : (q.correctIndex ?? 0)
      }));

      const state: DuelState = {
        roomId,
        players: [p1, p2],
        questions: selectedQuestions,
        currentQuestionIndex: 0,
        finished: false,
        questionStartTime: Date.now(),
        startedAt: new Date()
      };
      
      activeRooms.set(roomId, state);
      
      // Start the strict server timer
      state.timeoutId = setTimeout(() => handleQuestionTimeout(roomId), 21000);

      io.to(roomId).emit('duel:start', {
        roomId,
        players: [{ id: p1.id, name: p1.name, score: 0 }, { id: p2.id, name: p2.name, score: 0 }]
      });
      emitState(roomId);
    } catch (err) {
      p1.socket.leave(roomId);
      p2.socket.leave(roomId);
      p1.socket.emit('duel:waiting', { message: 'Matchmaking failed. Try again.' });
      p2.socket.emit('duel:waiting', { message: 'Matchmaking failed. Try again.' });
    }
  }

  async function saveDuelResults(state: Pick<DuelState,'roomId'|'startedAt'|'resultSavePromise'> & {
    players: Pick<Player,'id'|'userId'|'name'|'rating'|'score'|'attempts'>[]
  }) {
    if (state.resultSavePromise) return state.resultSavePromise;

    const save = async () => {
      if (process.env.DUEL_PERSISTED_RESULTS_ENABLED === 'false' && process.env.DUEL_DISTRIBUTED_ENABLED !== 'true') {
        const sortedPlayers = [...state.players].sort((a, b) => b.score - a.score);
        const isDraw = sortedPlayers[0].score === sortedPlayers[1].score;
        for (let index = 0; index < sortedPlayers.length; index += 1) {
          const player = sortedPlayers[index];
          if (!player.userId) continue;
          const isWinner = !isDraw && index === 0;
          const ratingChange = isDraw ? 5 : isWinner ? 25 : -15;
          const coinReward = isDraw ? 10 : isWinner ? 50 : 5;
          const opponent = sortedPlayers.find((candidate) => candidate !== player);
          const result = isDraw ? 'Draw' : isWinner ? 'Victory' : 'Defeat';
          await prisma.$transaction([
            prisma.user.update({
              where: { id: player.userId },
              data: { duelRating: { increment: ratingChange }, coins: { increment: coinReward } }
            }),
            prisma.activityLog.create({
              data: {
                userId: player.userId,
                eventDescription: `1v1 Duel ${result} vs ${opponent?.name || 'Opponent'}`,
                ratingDelta: ratingChange,
                coinDelta: coinReward,
                date: new Date()
              }
            })
          ]);
        }
        return;
      }

      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          await prisma.$transaction(async (tx) => {
            const existing = await tx.duelMatch.findUnique({
              where: { roomId: state.roomId },
              select: { id: true }
            });
            if (existing) return;

            const users = await tx.user.findMany({
              where: { id: { in: state.players.flatMap((player) => player.userId ? [player.userId] : []) } },
              select: { id: true, duelRating: true }
            });
            const usersById = new Map(users.map((user) => [user.id, user]));
            const ratedPlayers = state.players.filter((player) => player.userId && usersById.has(player.userId));
            const isRated = ratedPlayers.length === 2 && ratedPlayers[0].userId !== ratedPlayers[1].userId;
            const isDraw = state.players[0].score === state.players[1].score;
            const winner = isDraw ? null : state.players.reduce((best, player) => player.score > best.score ? player : best);
            const ratingChanges = new Map<string, { old: number; new: number; delta: number }>();

            if (isRated) {
              const playerA = ratedPlayers[0];
              const playerB = ratedPlayers[1];
              const ratingA = usersById.get(playerA.userId!)!.duelRating;
              const ratingB = usersById.get(playerB.userId!)!.duelRating;
              const scoreA: 0 | 0.5 | 1 = isDraw ? 0.5 : winner?.userId === playerA.userId ? 1 : 0;
              const changes = calculateDuelEloChanges(ratingA, ratingB, scoreA);
              ratingChanges.set(playerA.userId!, changes.playerA);
              ratingChanges.set(playerB.userId!, changes.playerB);
            }

            const duel = await tx.duelMatch.create({
              data: {
                roomId: state.roomId,
                mode: 'MCQ',
                status: 'FINISHED',
                isRated,
                createdById: state.players.find((player) => player.userId)?.userId || null,
                startedAt: state.startedAt,
                endedAt: new Date()
              }
            });

            await tx.duelPlayer.createMany({
              data: state.players.map((player) => {
                const user = player.userId ? usersById.get(player.userId) : undefined;
                const ratingChange = player.userId ? ratingChanges.get(player.userId) : undefined;
                const rank = isDraw || player.score === (winner?.score ?? -1) ? 1 : 2;
                return {
                  duelId: duel.id,
                  userId: user?.id || null,
                  displayName: player.name,
                  score: player.score,
                  rank,
                  ratingBefore: ratingChange?.old ?? null,
                  ratingAfter: ratingChange?.new ?? null
                };
              })
            });

            for (const player of state.players) {
              if (!player.userId || !usersById.has(player.userId)) continue;
              const coinReward = isDraw ? 10 : player === winner ? 50 : 5;
              const ratingChange = ratingChanges.get(player.userId);
              if (ratingChange) {
                const updated = await tx.user.updateMany({
                  where: { id: player.userId, duelRating: ratingChange.old },
                  data: { duelRating: ratingChange.new, coins: { increment: coinReward } }
                });
                if (updated.count !== 1) throw new Error('Duel rating changed concurrently; retry result persistence.');
                await tx.ratingHistory.create({
                  data: {
                    userId: player.userId,
                    eventType: 'DUEL',
                    oldRating: ratingChange.old,
                    newRating: ratingChange.new,
                    delta: ratingChange.delta,
                    reason: `1v1 duel ${isDraw ? 'draw' : player === winner ? 'victory' : 'defeat'}`,
                    duelId: duel.id
                  }
                });
              } else {
                await tx.user.update({
                  where: { id: player.userId },
                  data: { coins: { increment: coinReward } }
                });
              }

              const opponent = state.players.find((candidate) => candidate !== player);
              const outcome = isDraw ? 'Draw' : player === winner ? 'Victory' : 'Defeat';
              const delta = ratingChange?.delta || 0;
              await tx.activityLog.create({
                data: {
                  userId: player.userId,
                  eventDescription: `1v1 Duel ${outcome} vs ${opponent?.name || 'Opponent'}`,
                  ratingDelta: delta,
                  coinDelta: coinReward,
                  date: new Date()
                }
              });
              await tx.notification.create({
                data: {
                  userId: player.userId,
                  title: isDraw ? 'Duel Draw' : player === winner ? 'Duel Victory' : 'Duel Complete',
                  message: `${outcome}. ${ratingChange ? `Duel rating ${ratingChange.new} (${delta >= 0 ? '+' : ''}${delta}). ` : ''}Earned ${coinReward} coins.`,
                  type: isDraw || player === winner ? 'SUCCESS' : 'INFO',
                  link: '/duel'
                }
              });
            }
          }, { timeout: 15000 });
          const cleanup = setTimeout(() => {
            if (activeRooms.get(state.roomId) === state) activeRooms.delete(state.roomId);
          }, 5 * 60 * 1000);
          cleanup.unref();
          return;
        } catch (error) {
          const persisted = await prisma.duelMatch.findUnique({
            where: { roomId: state.roomId },
            select: { id: true }
          });
          if (persisted) return;
          if (attempt === 2) throw error;
          await new Promise((resolve) => setTimeout(resolve, 100 * (attempt + 1)));
        }
      }
    };

    state.resultSavePromise = save().catch((error) => {
      state.resultSavePromise = undefined;
      throw error;
    });
    return state.resultSavePromise;
  }

  async function finishForDisconnectedPlayer(state: DuelState, player: Player) {
    if (state.finished) return;
    state.finished = true;
    if (state.timeoutId) clearTimeout(state.timeoutId);
    state.players.forEach((active) => {
      if (active.reconnectTimeout) clearTimeout(active.reconnectTimeout);
    });
    player.score = -9999;
    io.to(state.roomId).emit('duel:feedback', {
      playerName: 'System',
      correct: false,
      concept: 'Opponent disconnected. The match has ended.'
    });
    emitState(state.roomId);
    try {
      await saveDuelResults(state);
    } catch (error) {
      console.error(`[Duel] Could not persist disconnected match ${state.roomId}:`, error);
      io.to(state.roomId).emit('duel:error', { message: 'Duel results could not be saved yet. Please contact support.' });
    }
  }

  io.on('connection', (socket: Socket) => {

    socket.on('duel:resume', async (payload: unknown) => {
      if (process.env.DUEL_RECONNECT_GRACE_ENABLED !== 'true') {
        return socket.emit('duel:resumeError', { message: 'Duel reconnection is disabled.' });
      }
      const parsed = resumePayloadSchema.safeParse(payload);
      if (!parsed.success) return socket.emit('duel:resumeError', { message: 'Invalid duel resume request.' });
      try {
        const identity = verifyDuelSocketIdentity(socket.handshake.auth?.token);
        if (!identity) throw new Error('Sign in to resume this duel.');
        const user = await resolveAccount(identity);
        if (!user) throw new Error('Duel account could not be verified. Sign in again and retry.');
        const state = activeRooms.get(parsed.data.roomId);
        const player = state?.players.find((active) => active.userId === user.id);
        if (!state || state.finished || !player) {
          throw new Error('This duel is no longer available to resume.');
        }
        if (player.socket.connected && player.id !== socket.id) {
          throw new Error('This player is already connected to the duel.');
        }

        if (player.reconnectTimeout) clearTimeout(player.reconnectTimeout);
        player.reconnectTimeout = undefined;
        player.id = socket.id;
        player.socket = socket;
        await socket.join(state.roomId);
        socket.emit('duel:resumed', { roomId: state.roomId });
        emitState(state.roomId);
      } catch (error) {
        socket.emit('duel:resumeError', { message: error instanceof Error ? error.message : 'Could not resume duel.' });
      }
    });

    socket.on('duel:join', async (payload: unknown) => {
      const parsed = matchmakingPayloadSchema.safeParse(payload);
      if (!parsed.success) return socket.emit('duel:error', { message: 'Invalid matchmaking request.' });
      if (matchmakingQueue.some(p => p.id === socket.id) || resolvingPlayers.has(socket.id)) return;
      resolvingPlayers.add(socket.id);
      try {
        const player = await resolvePlayer(socket, parsed.data.name);
        if (!socket.connected) return;
        if (player.userId && (
          matchmakingQueue.some((queued) => queued.userId === player.userId) ||
          Array.from(activeRooms.values()).some((room) => !room.finished && room.players.some((active) => active.userId === player.userId))
        )) {
          socket.emit('duel:error', { message: 'This account is already queued or playing a duel.' });
          return;
        }
        const queuedPlayer: QueuedPlayer = { ...player, queuedAt: Date.now() };
        matchmakingQueue.push(queuedPlayer);
        socket.emit('duel:waiting', { message: `Queued. Searching for opponents near Rating: ${player.rating}...` });
      } catch (error) {
        socket.emit('duel:error', { message: error instanceof Error ? error.message : 'Could not join matchmaking.' });
      } finally {
        resolvingPlayers.delete(socket.id);
      }
    });

    socket.on('duel:createCustom', async (payload: unknown) => {
      const parsed = customMatchPayloadSchema.safeParse(payload);
      if (!parsed.success) return socket.emit('duel:error', { message: 'Select exactly seven valid approved questions.' });
      try {
        const player = await resolvePlayer(socket, parsed.data.name);
        if (!socket.connected) return;
        const questionIds = parsed.data.questionIds;
        let code = randomBytes(4).toString('hex').slice(0, 6).toUpperCase();
        while (customWaitingRooms.has(code)) code = randomBytes(4).toString('hex').slice(0, 6).toUpperCase();

        for (const [existingCode, room] of customWaitingRooms.entries()) {
          if (room.host.id === socket.id) customWaitingRooms.delete(existingCode);
        }

        customWaitingRooms.set(code, { host: player, customQuestionIds: questionIds, joining: false });
        socket.emit('duel:customCreated', { roomCode: code });
      } catch (error) {
        socket.emit('duel:error', { message: error instanceof Error ? error.message : 'Could not create custom match.' });
      }
    });

    socket.on('duel:joinCustom', async (payload: unknown) => {
      const parsed = joinCustomPayloadSchema.safeParse(payload);
      if (!parsed.success) return socket.emit('duel:error', { message: 'Enter a valid six-character room code.' });
      const code = parsed.data.roomCode.toUpperCase();
      const room = customWaitingRooms.get(code);
      if (!room) return socket.emit('duel:error', { message: 'Invalid or expired room code.' });
      if (room.host.id === socket.id) return; 
      if (room.joining) return socket.emit('duel:error', { message: 'Another player is already joining this room.' });
      
      room.joining = true;
      try {
        const p2 = await resolvePlayer(socket, parsed.data.name);
        if (!socket.connected) {
          room.joining = false;
          return;
        }
        if (p2.userId && (
          room.host.userId === p2.userId ||
          Array.from(activeRooms.values()).some((active) => !active.finished && active.players.some((player) => player.userId === p2.userId)) ||
          matchmakingQueue.some((queued) => queued.userId === p2.userId)
        )) {
          room.joining = false;
          socket.emit('duel:error', { message: 'This account is already queued or playing a duel.' });
          return;
        }
        customWaitingRooms.delete(code);
        await initializeMatch(room.host, p2, room.customQuestionIds);
      } catch (error) {
        room.joining = false;
        socket.emit('duel:error', { message: error instanceof Error ? error.message : 'Could not join custom match.' });
      }
    });

    socket.on('duel:answer', async (payload: unknown) => {
      const parsed = z.object({
        roomId: z.string().min(1).max(128),
        questionId: z.string().min(1).max(128),
        answerIndex: z.number().int().min(0).max(15)
      }).safeParse(payload);
      if (!parsed.success) return;
      const { roomId, questionId, answerIndex } = parsed.data;
      const state = activeRooms.get(roomId);
      if (!state || state.finished) return;

      const currentQ = state.questions[state.currentQuestionIndex];
      if (currentQ.id !== questionId || answerIndex >= currentQ.options.length) return;

      const player = state.players.find(p => p.id === socket.id);
      if (!player || player.attempts >= 2) return;

      const isCorrect = currentQ.correctIndex === answerIndex;

      if (isCorrect) {
        player.score += 100;
      } else {
        player.score -= 20; 
        player.attempts += 1;
      }

      io.to(roomId).emit('duel:feedback', {
        playerId: player.id,
        playerName: player.name,
        correct: isCorrect,
        attemptsLeft: 2 - player.attempts,
        concept: currentQ.track?.title || 'General'
      });

      if (isCorrect) {
        if (state.timeoutId) clearTimeout(state.timeoutId);
        state.currentQuestionIndex++;
        state.players.forEach(p => p.attempts = 0); 
        
        if (state.currentQuestionIndex >= state.questions.length) {
          state.finished = true;
          try {
            await saveDuelResults(state);
          } catch (error) {
            console.error(`[Duel] Could not persist results for ${roomId}:`, error);
            io.to(roomId).emit('duel:error', { message: 'Duel results could not be saved yet. Please contact support.' });
          }
        } else {
          // Restart timer for the next question
          state.questionStartTime = Date.now();
          state.timeoutId = setTimeout(() => handleQuestionTimeout(roomId), 21000);
        }
      }
      
      emitState(roomId);
    });

    socket.on('chat:message', ({ roomId, message }) => {
      const state = activeRooms.get(roomId);
      if (!state) return;
      const player = state.players.find(p => p.id === socket.id);
      if (!player) return;
      
      io.to(roomId).emit('chat:message', {
        senderId: player.id,
        senderName: player.name,
        message,
        timestamp: new Date().toISOString()
      });
    });

    socket.on('chat:image', ({ roomId, imageUrl }) => {
      const state = activeRooms.get(roomId);
      if (!state) return;
      const player = state.players.find(p => p.id === socket.id);
      if (!player) return;

      io.to(roomId).emit('chat:image', {
        senderId: player.id,
        senderName: player.name,
        imageUrl,
        timestamp: new Date().toISOString()
      });
    });

    socket.on('webrtc:offer', ({ roomId, offer }) => {
      if(!activeRooms.get(roomId)?.players.some(p=>p.id===socket.id))return;
      socket.to(roomId).emit('webrtc:offer', { senderId: socket.id, offer });
    });

    socket.on('webrtc:answer', ({ roomId, answer }) => {
      if(!activeRooms.get(roomId)?.players.some(p=>p.id===socket.id))return;
      socket.to(roomId).emit('webrtc:answer', { senderId: socket.id, answer });
    });

    socket.on('webrtc:ice-candidate', ({ roomId, candidate }) => {
      if(!activeRooms.get(roomId)?.players.some(p=>p.id===socket.id))return;
      socket.to(roomId).emit('webrtc:ice-candidate', { senderId: socket.id, candidate });
    });

    socket.on('webrtc:leave', ({ roomId }) => {
      if(!activeRooms.get(roomId)?.players.some(p=>p.id===socket.id))return;
      socket.to(roomId).emit('webrtc:leave', { senderId: socket.id });
    });

    socket.on('disconnect', () => {
      matchmakingQueue = matchmakingQueue.filter(p => p.id !== socket.id);

      for (const [code, room] of customWaitingRooms.entries()) {
        if (room.host.id === socket.id) customWaitingRooms.delete(code);
      }
      
      for (const [roomId, state] of activeRooms.entries()) {
        if (state.players.some(p => p.id === socket.id) && !state.finished) {
          const disconnectedPlayer = state.players.find(p => p.id === socket.id);
          if (!disconnectedPlayer) continue;

          if (process.env.DUEL_RECONNECT_GRACE_ENABLED === 'true' && disconnectedPlayer.userId) {
            const disconnectedSocketId = socket.id;
            disconnectedPlayer.reconnectTimeout = setTimeout(() => {
              if (disconnectedPlayer.id === disconnectedSocketId && !state.finished) {
                void finishForDisconnectedPlayer(state, disconnectedPlayer);
              }
            }, 20000);
            disconnectedPlayer.reconnectTimeout.unref();
            io.to(roomId).emit('duel:connection', {
              playerId: disconnectedPlayer.id,
              online: false,
              graceSeconds: 20
            });
          } else {
            void finishForDisconnectedPlayer(state, disconnectedPlayer);
          }
        }
      }
    });
  });
}