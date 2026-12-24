import {fetchApi,fetchApiWithRetry} from './api';

const original=global.fetch;
afterEach(()=>{global.fetch=original;jest.useRealTimers();});

test('leaving one page cancels its request without interrupting a concurrent token check',async()=>{
  let release!:(res:Response)=>void;
  const token=new Promise<Response>(resolve=>{release=resolve;});
  const mock=jest.fn().mockImplementationOnce(()=>token)
    .mockResolvedValueOnce(Response.json({ok:true}));
  global.fetch=mock;
  const controller=new AbortController();
  const first=fetchApi('/one',{signal:controller.signal});
  const second=fetchApi('/two');
  controller.abort();
  await expect(first).rejects.toMatchObject({name:'AbortError'});
  release(Response.json({token:'fixture'}));
  await expect(second).resolves.toEqual({ok:true});
  expect(mock).toHaveBeenCalledTimes(2);
  expect(mock.mock.calls[1][0]).toMatch(/\/two$/);
  expect(mock.mock.calls[1][1].headers.get('authorization')).toBe('Bearer fixture');
});

test('cancelled retry leaves no pending backoff and sends no further requests',async()=>{
  jest.useFakeTimers();
  global.fetch=jest.fn().mockResolvedValue(Response.json({error:'busy'},{status:503}));
  const controller=new AbortController();
  const task=fetchApiWithRetry('/health',{signal:controller.signal,requireAuth:false},{initialDelayMs:3000});
  await jest.advanceTimersByTimeAsync(1);
  controller.abort();
  await expect(task).rejects.toMatchObject({name:'AbortError'});
  await jest.runAllTimersAsync();
  expect(global.fetch).toHaveBeenCalledTimes(1);
});

test('protected dispatch fails closed on missing token and sends no backend request',async()=>{
  const mock=jest.fn().mockResolvedValue(Response.json({error:'not signed in'},{status:401}));
  global.fetch=mock;
  await expect(fetchApi('/protected',{method:'POST',body:'{}',requireVerifiedAuth:true})).rejects.toMatchObject({status:401,data:{code:'MEMBER_TOKEN_UNAVAILABLE'}});
  expect(mock).toHaveBeenCalledTimes(2);
  expect(mock.mock.calls.every(args=>args[0]==='/api/auth/api-token')).toBe(true);
});
test('protected dispatch retries only token acquisition, then sends one authenticated POST',async()=>{
  const mock=jest.fn().mockResolvedValueOnce(Response.json({token:null})).mockResolvedValueOnce(Response.json({token:'fresh.fixture.token'})).mockResolvedValueOnce(Response.json({error:'expired'},{status:401}));
  global.fetch=mock;
  await expect(fetchApi('/protected',{method:'POST',body:'{}',requireVerifiedAuth:true})).rejects.toMatchObject({status:401});
  expect(mock).toHaveBeenCalledTimes(3);
  expect(mock.mock.calls[2][0]).toMatch(/\/protected$/);
  expect(mock.mock.calls[2][1].headers.get('Authorization')).toBe('Bearer fresh.fixture.token');
});
