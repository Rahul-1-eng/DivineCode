import { Router } from 'express';

export type HealthCheck = () => Promise<void | Record<string, number>>;

export interface HealthChecks {
  database: HealthCheck;
  redis: HealthCheck;
  queue: HealthCheck;
}

export interface HealthCheckResult {
  status: 'ok' | 'error';
  [key: string]: string | number;
}

export interface HealthReport {
  status: 'ok' | 'degraded';
  checks: Record<keyof HealthChecks, HealthCheckResult>;
}

async function runCheck(check: HealthCheck, timeoutMs: number): Promise<HealthCheckResult> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      check(),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error('health check timed out')), timeoutMs);
      })
    ]);
    return { status: 'ok', ...(result || {}) };
  } catch {
    return { status: 'error' };
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

export async function collectHealthReport(checks: HealthChecks, timeoutMs = 2500): Promise<HealthReport> {
  const [database, redis, queue] = await Promise.all([
    runCheck(checks.database, timeoutMs),
    runCheck(checks.redis, timeoutMs),
    runCheck(checks.queue, timeoutMs)
  ]);
  const results = { database, redis, queue };
  const healthy = Object.values(results).every((check) => check.status === 'ok');

  return { status: healthy ? 'ok' : 'degraded', checks: results };
}

export function createHealthRouter(checks: HealthChecks, enabled = true) {
  const router = Router();

  router.get('/health', async (_req, res) => {
    if (!enabled) return res.sendStatus(404);

    const report = await collectHealthReport(checks);
    return res.status(report.status === 'ok' ? 200 : 503).json(report);
  });

  return router;
}
