import { collectHealthReport } from './healthRoutes';

describe('collectHealthReport', () => {
  it('reports healthy database, Redis, and queue checks', async () => {
    const report = await collectHealthReport({
      database: async () => undefined,
      redis: async () => undefined,
      queue: async () => ({ waiting: 2, active: 1 })
    });

    expect(report).toEqual({
      status: 'ok',
      checks: {
        database: { status: 'ok' },
        redis: { status: 'ok' },
        queue: { status: 'ok', waiting: 2, active: 1 }
      }
    });
  });

  it('marks individual failures and timeouts as degraded', async () => {
    const report = await collectHealthReport({
      database: async () => { throw new Error('database unavailable'); },
      redis: async () => undefined,
      queue: () => new Promise(() => undefined)
    }, 10);

    expect(report.status).toBe('degraded');
    expect(report.checks.database.status).toBe('error');
    expect(report.checks.redis.status).toBe('ok');
    expect(report.checks.queue.status).toBe('error');
  });
});
