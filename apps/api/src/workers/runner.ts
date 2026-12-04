import '../config/env';
import { createAdapter } from '@socket.io/redis-adapter';
import { Server } from 'socket.io';
import { getSharedRedisConnection } from '../queues/redis';
import { startQueueWorkers } from './index';

if (process.env.ENABLE_API_WORKERS !== 'true') {
  throw new Error('Set ENABLE_API_WORKERS=true to run the background worker process.');
}

const workerIo = new Server();
const redis = getSharedRedisConnection();
workerIo.adapter(createAdapter(redis.duplicate(), redis.duplicate()));

startQueueWorkers(workerIo);
