import {authoredImageSource,MAX_QUESTION_IMAGE_BYTES} from './questionBuilder';
export const MAX_CONTEST_COVER_BYTES=128*1024;

export function coverDataSource(raw:unknown):string|undefined{
 if(typeof raw!=='string'||raw.length>Math.ceil(MAX_CONTEST_COVER_BYTES/3)*4+23)return;
 return authoredImageSource(raw);
}
type RasterOptions={bytes:number;width:number;height:number;fit:'contain'|'cover';validate:(image:unknown)=>string|undefined};
async function prepareRaster(file:File,options:RasterOptions):Promise<string>{
 if(!['image/jpeg','image/png','image/webp','image/gif'].includes(file.type)||!file.size||file.size>2*1024*1024)throw Error('Choose a PNG, JPEG, WebP or GIF up to 2 MB.');
 const url=URL.createObjectURL(file);
 try{
  const image=new Image();
  await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(Error('Could not open this image.'));image.src=url;});
  const w=image.naturalWidth,h=image.naturalHeight;
  if(!w||!h||w*h>20000000)throw Error('Image dimensions are too large.');
  // Static local raster output strips provenance metadata and active content.
  // Artwork uses a centered crop; question illustrations retain their full shape.
  const canvas=document.createElement('canvas');
  const crop=options.fit==='cover';
  const scale=Math.min(1,options.width/w,options.height/h);
  canvas.width=crop?options.width:Math.max(1,Math.round(w*scale));
  canvas.height=crop?options.height:Math.max(1,Math.round(h*scale));
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('Image preview is unavailable.');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
  if(crop){
    const ratio=Math.max(canvas.width/w,canvas.height/h);
    const sw=canvas.width/ratio,sh=canvas.height/ratio;
    ctx.drawImage(image,(w-sw)/2,(h-sh)/2,sw,sh,0,0,canvas.width,canvas.height);
  }else ctx.drawImage(image,0,0,canvas.width,canvas.height);
  const encodings:[string,number?][]=[['image/png'],['image/jpeg',.94],['image/jpeg',.85],['image/jpeg',.72]];
  if(crop)encodings.push(['image/jpeg',.60]);
  for(const [mime,quality] of encodings){
   const candidate=canvas.toDataURL(mime,quality);
   if(candidate.length<=Math.ceil(options.bytes/3)*4+23&&options.validate(candidate))return candidate;
  }
  throw Error('This image is still too large after local compression. Crop or simplify it to preserve readability.');
 }finally{URL.revokeObjectURL(url);}
}
export const prepareQuestionImage=(file:File)=>prepareRaster(file,{bytes:MAX_QUESTION_IMAGE_BYTES,width:1800,height:1800,fit:'contain',validate:authoredImageSource});
export const prepareContestCover=(file:File)=>prepareRaster(file,{bytes:MAX_CONTEST_COVER_BYTES,width:960,height:300,fit:'cover',validate:coverDataSource});
