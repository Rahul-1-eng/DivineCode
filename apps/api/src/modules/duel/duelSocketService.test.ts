import jwt from 'jsonwebtoken';
import { Server, Socket } from 'socket.io';
import { prisma } from '../../prisma/client';
import { setupDuelSockets } from './duelSocketService';

jest.mock('../../prisma/client', () => ({
  prisma: {
    user: {
      findUnique: jest.fn(),
      update: jest.fn().mockResolvedValue({})
    },
    interviewQuestion: {
      findMany: jest.fn()
    },
    activityLog: {
      create: jest.fn().mockResolvedValue({})
    },
    $transaction: jest.fn(async (operations: Promise<unknown>[]) => Promise.all(operations))
  }
}));

type TestSocket = {
  id: string;
  connected: boolean;
  handshake: { auth: { token: string } };
  handlers: Map<string, (payload?: any) => unknown>;
  emitted: Array<{ event: string; payload: any }>;
  joinedRooms: string[];
  on: (event: string, handler: (payload?: any) => unknown) => void;
  emit: (event: string, payload: any) => void;
  join: (room: string) => Promise<void>;
  leave: (room: string) => void;
  trigger: (event: string, payload?: any) => unknown;
};

function createSocket(id: string, userId: string): TestSocket {
  const socket: TestSocket = {
    id,
    connected: true,
    handshake: { auth: { token: jwt.sign({ id: userId }, 'duel-reconnect-test-secret') } },
    handlers: new Map(),
    emitted: [],
    joinedRooms: [],
    on(event, handler) {
      this.handlers.set(event, handler);
    },
    emit(event, payload) {
      this.emitted.push({ event, payload });
    },
    async join(room) {
      this.joinedRooms.push(room);
    },
    leave() {},
    trigger(event, payload) {
      if (event === 'disconnect') this.connected = false;
      return this.handlers.get(event)?.(payload);
    }
  };
  return socket;
}

describe('duel socket reconnect grace', () => {
  const originalSecret = process.env.NEXTAUTH_SECRET;
  const originalReconnectFlag = process.env.DUEL_RECONNECT_GRACE_ENABLED;
  const originalPersistedFlag = process.env.DUEL_PERSISTED_RESULTS_ENABLED;
  const broadcasts: Array<{ room: string; event: string; payload: any }> = [];
  let connectHandler: ((socket: Socket) => void) | undefined;

  beforeEach(() => {
    jest.useFakeTimers();
    process.env.NEXTAUTH_SECRET = 'duel-reconnect-test-secret';
    process.env.DUEL_RECONNECT_GRACE_ENABLED = 'true';
    process.env.DUEL_PERSISTED_RESULTS_ENABLED = 'false';
    broadcasts.length = 0;
    (prisma.user.findUnique as jest.Mock).mockImplementation(({ where }) => Promise.resolve({
      id: where.id || 'user-by-email',
      email: `${where.id || 'user-by-email'}@example.com`,
      username: where.id,
      name: where.id,
      duelRating: 1200
    }));
    (prisma.interviewQuestion.findMany as jest.Mock).mockResolvedValue(
      Array.from({ length: 7 }, (_, index) => ({
        id: `question-${index}`,
        prompt: `Question ${index}`,
        options: ['A', 'B'],
        correctIndex: 0,
        track: { title: 'Testing' }
      }))
    );
    (prisma.user.update as jest.Mock).mockClear();
    (prisma.activityLog.create as jest.Mock).mockClear();
    (prisma.$transaction as jest.Mock).mockClear();

    const io = {
      on: (_event: string, handler: (socket: Socket) => void) => { connectHandler = handler; },
      to: (room: string) => ({
        emit: (event: string, payload: any) => broadcasts.push({ room, event, payload })
      })
    };
    setupDuelSockets(io as unknown as Server);
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  afterAll(() => {
    if (originalSecret === undefined) delete process.env.NEXTAUTH_SECRET;
    else process.env.NEXTAUTH_SECRET = originalSecret;
    if (originalReconnectFlag === undefined) delete process.env.DUEL_RECONNECT_GRACE_ENABLED;
    else process.env.DUEL_RECONNECT_GRACE_ENABLED = originalReconnectFlag;
    if (originalPersistedFlag === undefined) delete process.env.DUEL_PERSISTED_RESULTS_ENABLED;
    else process.env.DUEL_PERSISTED_RESULTS_ENABLED = originalPersistedFlag;
  });

  async function createActiveMatch() {
    const host = createSocket('host-socket', 'user-1');
    const opponent = createSocket('opponent-socket', 'user-2');
    connectHandler?.(host as unknown as Socket);
    connectHandler?.(opponent as unknown as Socket);
    await host.trigger('duel:createCustom', {
      questionIds: Array.from({ length: 7 }, (_, index) => `question-${index}`)
    });
    const roomCode = host.emitted.find(({ event }) => event === 'duel:customCreated')?.payload.roomCode;
    await opponent.trigger('duel:joinCustom', { roomCode });
    const roomId = broadcasts.find(({ event }) => event === 'duel:start')?.payload.roomId;
    return { host, opponent, roomId };
  }

  it('resumes an authenticated player in their active match and rejects another account', async () => {
    const { host, roomId } = await createActiveMatch();
    const duplicateConnection = createSocket('duplicate-socket', 'user-1');
    connectHandler?.(duplicateConnection as unknown as Socket);
    await duplicateConnection.trigger('duel:resume', { roomId });
    expect(duplicateConnection.emitted.find(({ event }) => event === 'duel:resumeError')?.payload.message)
      .toBe('This player is already connected to the duel.');
    expect(duplicateConnection.joinedRooms).toHaveLength(0);

    await host.trigger('disconnect');
    expect(broadcasts.some(({ event, payload }) => event === 'duel:connection' && payload.online === false)).toBe(true);

    const wrongAccount = createSocket('wrong-account-socket', 'user-3');
    connectHandler?.(wrongAccount as unknown as Socket);
    await wrongAccount.trigger('duel:resume', { roomId });
    expect(wrongAccount.emitted.find(({ event }) => event === 'duel:resumeError')?.payload.message)
      .toBe('This duel is no longer available to resume.');
    expect(wrongAccount.joinedRooms).toHaveLength(0);

    const resumed = createSocket('resumed-socket', 'user-1');
    connectHandler?.(resumed as unknown as Socket);
    await resumed.trigger('duel:resume', { roomId });
    expect(resumed.joinedRooms).toContain(roomId);
    expect(resumed.emitted.some(({ event }) => event === 'duel:resumed')).toBe(true);
    expect(broadcasts.some(({ event, payload }) =>
      event === 'duel:state' && payload.players.some((player: { id: string; online: boolean }) =>
        player.id === 'resumed-socket' && player.online
      )
    )).toBe(true);

    await jest.advanceTimersByTimeAsync(20000);
    expect(broadcasts.some(({ event, payload }) =>
      event === 'duel:feedback' && payload.concept === 'Opponent disconnected. The match has ended.'
    )).toBe(false);
  });

  it('forfeits when an authenticated player does not reconnect within 20 seconds', async () => {
    const { host } = await createActiveMatch();
    await host.trigger('disconnect');
    await jest.advanceTimersByTimeAsync(20000);
    expect(broadcasts.some(({ event, payload }) =>
      event === 'duel:feedback' && payload.concept === 'Opponent disconnected. The match has ended.'
    )).toBe(true);
  });
});
