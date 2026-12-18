const assert=require('node:assert/strict');
if(process.env.DIVINECODE_TEST_DATABASE!=='disposable'||!['localhost','127.0.0.1'].includes(new URL(process.env.REDIS_URL).hostname))throw Error('Use local isolated Redis');
const {createGenerationWorker,enqueueGeneration,closeGenerationQueue}=require('../../apps/api/dist/queues/aiQueue');
const {getSharedRedisConnection}=require('../../apps/api/dist/queues/redis');
let calls=0;
const worker=createGenerationWorker(async(model,body)=>{
  calls++;
  if(calls===1)throw Object.assign(Error('temporary'),{response:{status:503}});
  return {answer:body.question};
});
async function test(){
  await worker.waitUntilReady();
  const results=await Promise.all(Array.from({length:5},()=>enqueueGeneration('fixture',{question:'test'},7000)));
  assert.equal(calls,2);
  assert.deepEqual(results,Array(5).fill({answer:'test'}));
  console.log('Five identical requests, one queued generation with one retry, five matching responses passed');
}
test().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{
  await worker.close();await closeGenerationQueue();await getSharedRedisConnection().quit();
});
