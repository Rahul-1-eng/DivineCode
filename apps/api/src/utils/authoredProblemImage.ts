// Contest-owned illustrations are bounded canonical PNG/JPEG raster data.
// Never accept links, SVG/HTML, arbitrary data URLs, or URL fetching.
export const MAX_QUESTION_IMAGE_BYTES=384*1024;
const dimensionsOK=(w:number,h:number)=>Number.isInteger(w)&&Number.isInteger(h)&&w>0&&h>0&&w<=1800&&h<=1800&&w*h<=3240000;
function jpegDimensions(bytes:Buffer):boolean{
 if(bytes.length<12||bytes[0]!==0xff||bytes[1]!==0xd8||bytes[2]!==0xff||bytes[bytes.length-2]!==0xff||bytes[bytes.length-1]!==0xd9)return false;
 let pos=2;
 while(pos+4<bytes.length){
  if(bytes[pos++]!==0xff)return false;
  while(pos<bytes.length&&bytes[pos]===0xff)pos++;
  const marker=bytes[pos++];
  if(marker===0xda||marker===0xd9)return false;
  if(marker===0x01||(marker>=0xd0&&marker<=0xd7))continue;
  if(pos+2>bytes.length)return false;
  const size=bytes.readUInt16BE(pos);
  if(size<2||pos+size>bytes.length)return false;
  if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)){
   return size>=8&&dimensionsOK(bytes.readUInt16BE(pos+5),bytes.readUInt16BE(pos+3));
  }
  pos+=size;
 }
 return false;
}
export function validateAuthoredProblemImage(raw:unknown):string|null{
 if(typeof raw!=='string'||raw.length>Math.ceil(MAX_QUESTION_IMAGE_BYTES/3)*4+23)return null;
 const match=/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(raw);
 if(!match||match[2].length%4!==0)return null;
 const bytes=Buffer.from(match[2],'base64');
 if(!bytes.length||bytes.length>MAX_QUESTION_IMAGE_BYTES||bytes.toString('base64')!==match[2])return null;
 if(match[1]==='png'){
  if(bytes.length<45||bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||bytes.readUInt32BE(8)!==13||bytes.subarray(12,16).toString()!=='IHDR'||bytes.subarray(bytes.length-12).toString('hex')!=='0000000049454e44ae426082'||!dimensionsOK(bytes.readUInt32BE(16),bytes.readUInt32BE(20)))return null;
 }else if(!jpegDimensions(bytes))return null;
 return raw;
}
