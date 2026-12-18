import {Worker} from 'node:worker_threads';

type Extraction={text:string;pages:number}|{error:string};
let active=0;
export async function readPdf(file:Buffer,extended=false):Promise<Extraction>{
  if(file.subarray(0,5).toString()!=='%PDF-')return {error:'Choose a valid PDF.'};
  if(active>=2)return {error:'The PDF reader is busy. Please retry shortly.'};
  active++;
  let worker:Worker|undefined;
  let timeout:ReturnType<typeof setTimeout>|undefined;
  try{
    const path=require.resolve('./pdfReader');
    const reader=worker=new Worker(path,{workerData:{file,extended},resourceLimits:{maxOldGenerationSizeMb:96},
      execArgv:path.endsWith('.ts')?['-r','ts-node/register/transpile-only']:[]});
    return await new Promise<Extraction>((resolve,reject)=>{
      timeout=setTimeout(()=>reject(Error('Timeout')),10000);
      reader.once('message',resolve);
      reader.once('error',reject);
      reader.once('exit',()=>reject(Error('Reader exited')));
    });
  }catch{return {error:'The PDF could not be read. Use an unlocked PDF with selectable text.'};}
  finally{clearTimeout(timeout);if(worker)await worker.terminate().catch(()=>{});active--;}
}
