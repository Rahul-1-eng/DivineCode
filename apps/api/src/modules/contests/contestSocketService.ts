import { Server, Socket } from 'socket.io';
import { prisma } from '../../prisma/client';
import { socketAccount } from '../auth/socketIdentity';

function validId(id: unknown): id is string { return typeof id === 'string' && id.length > 0 && id.length <= 128; }

export function setupContestSockets(io: Server) {
  io.on('connection', (socket: Socket) => {
    async function teamAccess(room: string) {
      const account = await socketAccount(socket);
      if (!account || !validId(room)) return null;
      const global = room.startsWith('contest_global_');
      const contestId = global ? room.slice('contest_global_'.length) : undefined;
      const participant = await prisma.contestParticipant.findFirst({ where: { userId: account.id, isOfficial: true, ...(global ? { contestId } : { teamId: room }) }, select: { contestId: true, teamId: true } });
      return participant ? { account, participant, global } : null;
    }
    socket.on('joinContest', async (id: unknown) => {
      if (!validId(id)) return;
      try {
        const account = await socketAccount(socket);
        if (!account) return;
        const member = await prisma.contestParticipant.findFirst({ where: { contestId: id, userId: account.id, isOfficial: true } });
        if (member) await socket.join('contest:' + id);
      } catch { /* connection can retry */ }
    });
    socket.on('sendLobbyMessage', async (data: any) => {
      try {
        if (!validId(data?.contestId) || typeof data.text !== 'string' || !data.text.trim() || data.text.length > 2000) return;
        const account = await socketAccount(socket);
        if (!account || !socket.rooms.has('contest:' + data.contestId)) return;
        const participant = await prisma.contestParticipant.findFirst({ where: { contestId: data.contestId, userId: account.id, isOfficial: true } });
        if (participant) io.to('contest:' + data.contestId).emit('lobbyMessage', { sender: account.username || account.name, text: data.text.trim() });
      } catch {}
    });
    socket.on('joinTeam', async (id: unknown) => {
      try { if (validId(id) && await teamAccess(id)) await socket.join('chatRoom:' + id); } catch {}
    });
    socket.on('sendTeamMessage', async (data: any) => {
      try {
        if (!data || !validId(data.contestId) || typeof data.content !== 'string' || !data.content.trim() || data.content.length > 2000) return;
        const room = data.teamId || 'contest_global_' + data.contestId;
        const access = await teamAccess(room);
        if (!access || access.participant.contestId !== data.contestId || !socket.rooms.has('chatRoom:' + room)) return;
        const { account, global } = access;
        if (global) {
          io.to('chatRoom:' + room).emit('teamMessage', { id: Date.now() + ':' + socket.id, content: data.content.trim(), sender: { username: account.username, name: account.name }, createdAt: new Date() });
        } else {
          const message = await prisma.teamMessage.create({ data: { contestId: data.contestId, teamId: room, senderId: account.id, content: data.content.trim() }, include: { sender: { select: { id: true, username: true, avatarUrl: true, name: true } } } });
          io.to('chatRoom:' + room).emit('teamMessage', message);
        }
      } catch { /* no raw database errors are sent to clients */ }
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
        if (!validId(room) || !await teamAccess(room)) return;
        await socket.join('voice:' + room);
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
