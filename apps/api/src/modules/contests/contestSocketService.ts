import { Server, Socket } from 'socket.io';
import { randomUUID } from 'node:crypto';
import { getSharedRedisConnection } from '../../queues/redis';
import { prisma } from '../../prisma/client';
import { socketAccount } from '../auth/socketIdentity';

function validId(id: unknown): id is string { return typeof id === 'string' && id.length > 0 && id.length <= 128; }

type Reply = (result: {ok: boolean; error?: string; history?: unknown[]}) => void;
function reply(ack: unknown, result: {ok: boolean; error?: string; history?: unknown[]}) {
  if (typeof ack === 'function') (ack as Reply)(result);
}
const denied = {ok:false,error:'Chat is available to approved contest participants only.'};
const unavailable = {ok:false,error:'Chat is temporarily unavailable. Retry shortly.'};
const limited = {ok:false,error:'Too many chat messages. Wait a moment.'};
const invalid = {ok:false,error:'Enter a valid message of at most 2,000 characters.'};
const GLOBAL_PREFIX = 'contest_global_';
const userRoom=(id:string)=>'contest-chat-user:'+id;
export function revokeContestChat(io:Server|undefined,userId:string,contestId:string,teamId?:string|null) {
  if (!io || !validId(userId) || !validId(contestId)) return;
  const rooms=['contest:'+contestId,'chatRoom:'+GLOBAL_PREFIX+contestId,'voice:'+GLOBAL_PREFIX+contestId];
  if (validId(teamId)) rooms.push('chatRoom:'+teamId,'voice:'+teamId);
  // The Redis adapter forwards this targeted eviction to all API instances.
  io.in(userRoom(userId)).socketsLeave(rooms);
  io.to(userRoom(userId)).emit('contestChatRevoked',{contestId});
}
function validText(value: unknown): value is string { return typeof value === 'string' && value.length <= 2000 && !!value.trim(); }
const COUNT_WITH_EXPIRY = "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]); end; return n";

async function chatQuota(userId: string): Promise<boolean> {
  const redis = getSharedRedisConnection();
  // Never queue indefinitely on a failed Redis connection. The adapter also depends on Redis.
  if (redis.status !== 'ready') throw Error('Chat quota unavailable');
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const count = await Promise.race([
      redis.eval(COUNT_WITH_EXPIRY, 1, 'contest-chat-rate:'+userId, '10'),
      new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('Chat quota unavailable')),2000);})
    ]);
    if (!Number.isFinite(Number(count))) throw Error('Invalid quota response');
    return Number(count) <= 10;
  } finally { clearTimeout(timer); }
}

export function setupContestSockets(io: Server) {
  io.on('connection', (socket: Socket) => {
    // Bound attempts before doing any database or Redis work; also bound each authenticated
    // user's sends across sockets and server instances through the shared Redis counter.
    let windowStart=Date.now(), requests=0;
    function withinSocketBudget() {
      if (Date.now()-windowStart>=10000) { windowStart=Date.now(); requests=0; }
      return ++requests<=25;
    }
    async function teamAccess(room: string) {
      const account = await socketAccount(socket);
      if (!account || !validId(room)) return null;
      const global = room.startsWith(GLOBAL_PREFIX);
      const contestId = global ? room.slice(GLOBAL_PREFIX.length) : undefined;
      if (global && !validId(contestId)) return null;
      const participant = await prisma.contestParticipant.findFirst({ where: { userId: account.id, isOfficial: true, ...(global ? { contestId } : { teamId: room }) }, select: { contestId: true, teamId: true } });
      return participant ? { account, participant, global } : null;
    }
    function emitGlobal(contestId:string, account:NonNullable<Awaited<ReturnType<typeof socketAccount>>>, content:string) {
      const message={id:randomUUID(),contestId,teamId:null,senderId:account.id,
        sender:{username:account.username,name:account.name},content,createdAt:new Date()};
      // One canonical contest-wide channel. Legacy problem pages still listen for
      // teamMessage in the old solo room; bridge only that room during rolling releases.
      io.to('contest:'+contestId).emit('lobbyMessage',{...message,sender:account.username||account.name,text:content});
      io.to('chatRoom:'+GLOBAL_PREFIX+contestId).emit('teamMessage',message);
    }
    socket.on('joinContest', async (id: unknown, ack?: Reply) => {
      if (!validId(id)) return reply(ack,denied);
      if (!withinSocketBudget()) return reply(ack,limited);
      try {
        const account = await socketAccount(socket);
        if (!account) return reply(ack,denied);
        const member = await prisma.contestParticipant.findFirst({ where: { contestId: id, userId: account.id, isOfficial: true },select:{contestId:true} });
        if (!member) return reply(ack,denied);
        if (!socket.rooms.has('contest:'+id) && socket.rooms.size>=16) return reply(ack,limited);
        await socket.join(['contest:' + id,userRoom(account.id)]);
        reply(ack,{ok:true});
      } catch { reply(ack,unavailable); }
    });
    socket.on('sendLobbyMessage', async (data: any, ack?: Reply) => {
      if (!validId(data?.contestId) || !validText(data?.text)) return reply(ack,invalid);
      if (!withinSocketBudget()) return reply(ack,limited);
      try {
        if (!socket.rooms.has('contest:' + data.contestId)) return reply(ack,denied);
        const account = await socketAccount(socket);
        if (!account) return reply(ack,denied);
        const participant = await prisma.contestParticipant.findFirst({ where: { contestId: data.contestId, userId: account.id, isOfficial: true },select:{contestId:true} });
        if (!participant) { await socket.leave('contest:'+data.contestId); return reply(ack,denied); }
        if (!await chatQuota(account.id)) return reply(ack,limited);
        emitGlobal(data.contestId,account,data.text.trim());
        reply(ack,{ok:true});
      } catch { reply(ack,unavailable); }
    });
    socket.on('joinTeam', async (id: unknown, ack?: Reply) => {
      if (!validId(id)) return reply(ack,denied);
      if (!withinSocketBudget()) return reply(ack,limited);
      try {
        const access=await teamAccess(id);
        if (!access) return reply(ack,denied);
        if (!socket.rooms.has('chatRoom:'+id) && socket.rooms.size>=16) return reply(ack,limited);
        await socket.join(['chatRoom:' + id,userRoom(access.account.id)]);
        // Team messages already live in the indexed TeamMessage table. Fetch a bounded
        // history only for a newly acknowledged client, after checking membership.
        if (typeof ack==='function' && !access.global) {
          const history=await prisma.teamMessage.findMany({where:{contestId:access.participant.contestId,teamId:id},
            orderBy:[{createdAt:'desc'},{id:'desc'}],take:50,
            include:{sender:{select:{id:true,username:true,avatarUrl:true,name:true}}}});
          reply(ack,{ok:true,history:history.reverse()});
        } else reply(ack,{ok:true});
      } catch { reply(ack,unavailable); }
    });
    socket.on('sendTeamMessage', async (data: any, ack?: Reply) => {
      if (!validId(data?.contestId) || !validText(data?.content)) return reply(ack,invalid);
      if (!withinSocketBudget()) return reply(ack,limited);
      try {
        const room = data.teamId || GLOBAL_PREFIX + data.contestId;
        if (!validId(room) || !socket.rooms.has('chatRoom:' + room)) return reply(ack,denied);
        const access = await teamAccess(room);
        if (!access || access.participant.contestId !== data.contestId) {
          await socket.leave('chatRoom:'+room);return reply(ack,denied);
        }
        const { account, global } = access;
        if (!await chatQuota(account.id)) return reply(ack,limited);
        if (global) emitGlobal(data.contestId,account,data.content.trim());
        else {
          const message = await prisma.teamMessage.create({ data: { contestId: data.contestId, teamId: room, senderId: account.id, content: data.content.trim() }, include: { sender: { select: { id: true, username: true, avatarUrl: true, name: true } } } });
          io.to('chatRoom:' + room).emit('teamMessage', message);
        }
        reply(ack,{ok:true});
      } catch { reply(ack,unavailable); }
    });
    socket.on('sync_code', async (data: any) => {
      try {
        if (!validId(data?.teamId) || typeof data.code !== 'string' || data.code.length > 100000) return;
        const access = await teamAccess(data.teamId);
        if (access && !access.global && socket.rooms.has('chatRoom:' + data.teamId)) socket.to('chatRoom:' + data.teamId).emit('code_updated', { code: data.code, senderId: access.account.id });
      } catch {}
    });
    socket.on('broadcastTeamSolve', async (data: any) => {
      try {
        if (!validId(data?.teamId) || typeof data.problemLabel !== 'string') return;
        const access = await teamAccess(data.teamId);
        if (!access || access.global) return;
        const solved = await prisma.submission.findFirst({ where: { userId: access.account.id, teamId: data.teamId, contestId: access.participant.contestId, verdict: 'ACCEPTED', contestProblem: { label: data.problemLabel } }, select: { id: true } });
        if (solved) io.to('chatRoom:' + data.teamId).emit('team_problem_solved', { solverId: access.account.id, solverName: access.account.username, message: access.account.username + ' solved Problem ' + data.problemLabel });
      } catch {}
    });
    socket.on('join-voice', async (room: unknown) => {
      try {
        if (!validId(room)) return;
        const access=await teamAccess(room);
        if (!access || access.global) return;
        await socket.join(['voice:' + room,userRoom(access.account.id)]);
        socket.to('voice:' + room).emit('user-joined-voice', socket.id);
      } catch {}
    });
    for (const [event, field] of [['voice-offer', 'offer'], ['voice-answer', 'answer'], ['voice-ice-candidate', 'candidate']]) {
      socket.on(event, async (data: any) => {
        try {
          if (!validId(data?.to) || !await socketAccount(socket) || JSON.stringify(data[field] || '').length > 30000) return;
          const peer = (await io.in(data.to).fetchSockets()).find(s => s.id === data.to);
          if (!peer || ![...socket.rooms].some(room => room.startsWith('voice:') && peer.rooms.has(room))) return;
          io.to(peer.id).emit(event, { from: socket.id, [field]: data[field] });
        } catch {}
      });
    }
    socket.on('leave-voice', async (room: unknown) => {
      if (!validId(room) || !socket.rooms.has('voice:' + room)) return;
      await socket.leave('voice:' + room);
      socket.to('voice:' + room).emit('user-left-voice', socket.id);
    });
  });
}
