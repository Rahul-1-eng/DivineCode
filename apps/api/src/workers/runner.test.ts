const mockIo = { adapter: jest.fn() };
const mockRedis = { duplicate: jest.fn().mockReturnValueOnce('publisher').mockReturnValueOnce('subscriber') };

jest.mock('socket.io', () => ({
  Server: jest.fn(() => mockIo)
}));
jest.mock('@socket.io/redis-adapter', () => ({
  createAdapter: jest.fn(() => 'redis-adapter')
}));
jest.mock('../queues/redis', () => ({
  getSharedRedisConnection: jest.fn(() => mockRedis)
}));
jest.mock('./index', () => ({
  startQueueWorkers: jest.fn(() => ({ judgeWorker: true }))
}));

describe('worker process entry point', () => {
  const originalEnabled = process.env.ENABLE_API_WORKERS;

  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.ENABLE_API_WORKERS;
    mockRedis.duplicate.mockReset().mockReturnValueOnce('publisher').mockReturnValueOnce('subscriber');
  });

  afterAll(() => {
    if (originalEnabled === undefined) delete process.env.ENABLE_API_WORKERS;
    else process.env.ENABLE_API_WORKERS = originalEnabled;
  });

  it('starts workers with a Redis-backed Socket.IO emitter when enabled', () => {
    process.env.ENABLE_API_WORKERS = 'true';
    jest.isolateModules(() => {
      require('./runner');

      const { Server } = require('socket.io');
      const { createAdapter } = require('@socket.io/redis-adapter');
      const { startQueueWorkers } = require('./index');

      expect(Server).toHaveBeenCalledTimes(1);
      expect(createAdapter).toHaveBeenCalledWith('publisher', 'subscriber');
      expect(mockIo.adapter).toHaveBeenCalledWith('redis-adapter');
      expect(startQueueWorkers).toHaveBeenCalledWith(mockIo);
    });
  });

  it('fails fast rather than silently exiting when the worker flag is disabled', () => {
    process.env.ENABLE_API_WORKERS = 'false';

    expect(() => jest.isolateModules(() => require('./runner'))).toThrow(
      'Set ENABLE_API_WORKERS=true to run the background worker process.'
    );
  });
});
