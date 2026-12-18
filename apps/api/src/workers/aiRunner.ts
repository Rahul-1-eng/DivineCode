import '../config/env';
import {createGenerationWorker} from '../queues/aiQueue';
import {getSharedRedisConnection} from '../queues/redis';
import {generateDirect,geminiKeyPool} from '../modules/ai/geminiKeys';

if(!geminiKeyPool().length)throw new Error('Configure the AI provider on this worker.');
const worker=createGenerationWorker(generateDirect);
worker.on('error',()=>console.error('AI queue connection unavailable'));
worker.on('failed',job=>console.warn('AI job failed',job?.id));
async function stop(){await worker.close();await getSharedRedisConnection().quit();}
process.once('SIGTERM',stop);
process.once('SIGINT',stop);
