import {isolatedJudgeFailover} from './isolatedJudgeFailover';
import type {QueueDb} from './isolatedJudgeQueue';
describe('failover configuration',()=>{
  const db={transaction:jest.fn()} as unknown as QueueDb;
  const workers=[{id:'azure',failureDomain:'azure-india'},{id:'backup',failureDomain:'other-host'}];
  test('disabled never accesses database; rejects duplicate failure domains',async()=>{
    const off=isolatedJudgeFailover(db,{enabled:false,workers});
    expect(await off.availability()).toEqual({kind:'disabled'});
    expect(await off.heartbeat('azure',true)).toEqual({kind:'disabled'});
    expect(await off.claim('azure',{jobId:'a'.repeat(32),requestDigest:'b'.repeat(64)})).toEqual({kind:'disabled'});
    expect(db.transaction).not.toHaveBeenCalled();
    expect(()=>isolatedJudgeFailover(db,{enabled:true,workers:[workers[0],{id:'duplicate',failureDomain:workers[0].failureDomain}]})).toThrow(/distinct/);
  });
  test('unknown identity and malformed scope do not access database',async()=>{
    const router=isolatedJudgeFailover(db,{enabled:true,workers});
    expect(await router.heartbeat('outsider',true)).toEqual({kind:'rejected'});
    expect(await router.claim('azure',{jobId:'bad',requestDigest:'b'.repeat(64)})).toEqual({kind:'rejected'});
    expect(db.transaction).not.toHaveBeenCalled();
  });
});
