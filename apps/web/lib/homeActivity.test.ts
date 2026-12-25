import {normalizeHomeActivity,loadHomeActivity,homeActivityError} from './homeActivity';
import {ApiError} from './api';
const original=global.fetch;
const summary={username:'fixture',coins:300,rating:1200,activity:[{date:'2026-12-25',count:4}]};
afterEach(()=>{global.fetch=original;jest.useRealTimers();});
test('normalizes only the public shape intended for the signed-in home widget',()=>{
  expect(normalizeHomeActivity({...summary,email:'private',activity:[{date:'2026-12-25',count:4,private:'ignored'}]})).toEqual({username:'fixture',coins:300,rating:1200,days:[{date:'2026-12-25',count:4,level:3}]});
  expect(normalizeHomeActivity({username:'old',coins:0,rating:0,submissions:[{createdAt:'2026-12-25T03:00:00Z'},{createdAt:'2026-12-25T04:00:00Z'}]}).days).toEqual([{date:'2026-12-25',count:2,level:2}]);
  for(const bad of [{error:'unavailable'},{...summary,coins:undefined},{...summary,activity:[{date:'2026-02-30',count:1}]},{...summary,activity:[{date:'2026-12-25',count:-1}]}])expect(()=>normalizeHomeActivity(bad)).toThrow();
});
test('temporary failure retries the authenticated GET and renders only a real successful response',async()=>{
  jest.useFakeTimers();
  const calls=jest.fn().mockResolvedValueOnce(Response.json({token:'fixture'})).mockResolvedValueOnce(Response.json({error:'starting'},{status:503})).mockResolvedValueOnce(Response.json({token:'fixture'})).mockResolvedValueOnce(Response.json(summary));
  global.fetch=calls;
  const result=loadHomeActivity(new AbortController().signal);
  const assertion=expect(result).resolves.toMatchObject({coins:300,rating:1200});
  await jest.runAllTimersAsync();await assertion;
  expect(calls.mock.calls.filter(x=>String(x[0]).includes('/profile/me'))).toHaveLength(2);
  expect(calls.mock.calls.filter(x=>String(x[0]).includes('/profile/me')).every(x=>x[1].headers.get('authorization')==='Bearer fixture')).toBe(true);
});
test('auth rejection does not retry the private endpoint or misrepresent activity as zero',async()=>{
  const calls=jest.fn().mockResolvedValueOnce(Response.json({token:'fixture'})).mockResolvedValueOnce(Response.json({error:'expired'},{status:401}));
  global.fetch=calls;
  await expect(loadHomeActivity(new AbortController().signal)).rejects.toMatchObject({status:401});
  expect(calls).toHaveBeenCalledTimes(2);
  expect(homeActivityError(new ApiError('raw error',401,{}))).toMatch(/Sign in again/);
});
