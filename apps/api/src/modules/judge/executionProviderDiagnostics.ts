// Keep primary-provider diagnostics useful without recording user code,
// test input, expected output, request headers, payloads, or external errors.
type Reason='http'|'timeout'|'connection'|'protocol';
const lastReported=new Map<Reason,number>();
export function reportWandboxFailure(reason:Reason,status?:number,now=Date.now()){
 const previous=lastReported.get(reason);
 if(previous!==undefined&&now-previous<60_000)return;
 lastReported.set(reason,now);
 const code=reason==='http'&&typeof status==='number'&&Number.isInteger(status)&&status>=100&&status<=599?status:undefined;
 console.warn('[Judge provider] Wandbox unavailable',{reason,...(code!==undefined?{httpStatus:code}:{})});
}

export const MAX_WANDBOX_JSON_BYTES=512*1024;

export async function readBoundedWandboxJson(response:Response):Promise<unknown>{
 const length=Number(response.headers.get('content-length'));
 if(Number.isFinite(length)&&length>MAX_WANDBOX_JSON_BYTES)throw Error('Provider response too large');
 if(!response.headers.get('content-type')?.toLowerCase().includes('application/json'))throw Error('Provider response content type is invalid');
 const reader=response.body?.getReader();
 if(!reader)throw Error('Missing provider response');
 const chunks:Uint8Array[]=[];let size=0;
 try{
   while(true){
     const {done,value}=await reader.read();
     if(done)break;
     if(!value)continue;
     size+=value.byteLength;
     if(size>MAX_WANDBOX_JSON_BYTES)throw Error('Provider response too large');
     chunks.push(value);
   }
 }catch(e){void reader.cancel().catch(()=>{});throw e;}
 finally{reader.releaseLock();}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,size)));
}
