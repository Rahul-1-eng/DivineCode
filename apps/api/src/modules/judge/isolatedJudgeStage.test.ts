import {generateKeyPairSync,randomBytes,sign} from 'node:crypto';
import {createIsolatedStage,STAGE_PROTOCOL,syntheticStageCase} from './isolatedJudgeStage';
import * as queue from './isolatedJudgeQueue';
jest.mock('./isolatedJudgeQueue');
const id=()=>randomBytes(16).toString('hex');
describe('isolated stage signed scope',()=>{
  test('authenticates one fixed fixture, denies replay, stale boot, wrong job and bad signature',async()=>{
    const key=generateKeyPairSync('ed25519'), bad=generateKeyPairSync('ed25519');
    const session=id(),jobId=id(),now=1000;
    const stage=createIsolatedStage({} as queue.QueueDb,{enabled:true,session,jobId,expires:1100,
      publicKey:key.publicKey.export({format:'der',type:'spki'}).subarray(-32).toString('base64')},()=>now);
    const instance=(stage.health() as any).instance;
    const signed=(override:any={},k=key.privateKey)=>{
      const payload=Buffer.from(JSON.stringify({protocol:STAGE_PROTOCOL,session,instance,nonce:id(),ts:now,op:'claim',body:{},...override}));
      return Buffer.from(JSON.stringify({payload:payload.toString('base64'),signature:sign(null,Buffer.concat([Buffer.from(STAGE_PROTOCOL+'\0'),payload]),k).toString('base64')}));
    };
    const claim=jest.mocked(queue.claimIsolatedCase).mockResolvedValue({kind:'idle'});
    const complete=jest.mocked(queue.completeIsolatedCase).mockResolvedValue({kind:'ack'});
    const first=signed();
    const results=await Promise.all([stage.handle(first),stage.handle(first)]);
    expect(results.map(x=>x.status).sort()).toEqual([200,400]);
    expect(claim).toHaveBeenCalledTimes(1);
    expect(claim).toHaveBeenCalledWith({},'stage_'+session,{jobId,requestDigest:syntheticStageCase(jobId).request.requestDigest});
    for(const input of [signed({},bad.privateKey),signed({instance:id()}),signed({session:id()}),signed({ts:now-31}),
      signed({op:'complete',body:{jobId:id(),leaseId:id(),receipt:{}}}),signed({op:'enqueue',body:{}})]){
      expect((await stage.handle(input)).status).toBe(400);
    }
    expect(complete).not.toHaveBeenCalled();
    const good=signed({op:'complete',body:{jobId,leaseId:id(),receipt:{}}});
    expect((await stage.handle(good)).status).toBe(200);
    expect(complete).toHaveBeenCalledTimes(1);
  });
});
