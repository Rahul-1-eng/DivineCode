import {MAX_WANDBOX_JSON_BYTES,readBoundedWandboxJson,reportWandboxFailure} from './executionProviderDiagnostics';

test('diagnostic only reports category and numeric status, throttled by category',()=>{
 const warn=jest.spyOn(console,'warn').mockImplementation(()=>{});
 try{
  reportWandboxFailure('http',403,1000);
  reportWandboxFailure('http',503,2000);
  reportWandboxFailure('connection',undefined,2000);
  reportWandboxFailure('http',429,61000);
  expect(warn.mock.calls).toEqual([
   ['[Judge provider] Wandbox unavailable',{reason:'http',httpStatus:403}],
   ['[Judge provider] Wandbox unavailable',{reason:'connection'}],
   ['[Judge provider] Wandbox unavailable',{reason:'http',httpStatus:429}]
  ]);
 }finally{warn.mockRestore();}
});

test('provider JSON is bounded by actual streamed bytes as well as headers',async()=>{
 await expect(readBoundedWandboxJson(Response.json({status:'0',program_output:'42'}))).resolves.toEqual({status:'0',program_output:'42'});
 await expect(readBoundedWandboxJson(new Response('x',{headers:{'content-type':'application/json','content-length':String(MAX_WANDBOX_JSON_BYTES+1)}}))).rejects.toThrow('too large');
 await expect(readBoundedWandboxJson(new Response(JSON.stringify({output:'x'.repeat(MAX_WANDBOX_JSON_BYTES)}),{headers:{'content-type':'application/json'}}))).rejects.toThrow('too large');
 await expect(readBoundedWandboxJson(new Response('<html>gateway</html>',{headers:{'content-type':'text/html'}}))).rejects.toThrow('content type');
});
