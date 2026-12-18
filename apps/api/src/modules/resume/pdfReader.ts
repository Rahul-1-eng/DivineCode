import {parentPort,workerData} from 'node:worker_threads';
import parse from 'pdf-parse';

if(parentPort){
  // This parser forwards its first argument to PDF.js. Buffer.slice aliases the
  // original data, so keep the worker's cloned bytes as a plain Uint8Array.
  const document={data:workerData.file as Uint8Array,isEvalSupported:false,disableFontFace:true};
  const max=workerData.extended?24:6;
  const length=workerData.extended?96000:24000;
  parse(document as unknown as Buffer,{max}).then(result=>{
    if(result.numpages>max || result.text.length>length)
      return parentPort.postMessage({error:'Use a résumé with up to '+max+' pages and '+length+' characters.'});
    const text=result.text.trim().replace(/\u0000/g,'');
    parentPort.postMessage(text.length>=60?{text,pages:result.numpages}:{error:'This PDF has little readable text. Use a searchable PDF.'});
  }).catch(()=>parentPort.postMessage({error:'Cannot read this PDF. Try an unlocked PDF with selectable text.'}));
}
