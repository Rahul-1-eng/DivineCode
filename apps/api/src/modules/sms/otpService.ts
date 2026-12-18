import axios from 'axios';
import crypto from 'crypto';
import {getSigningSecret} from '../../config/signingSecret';

const apiKey=()=>process.env.FAST2SMS_API_KEY?.trim();
export const smsEnabled=()=>!!apiKey();

export function normalizePhone(raw:unknown):string|null{
  if(typeof raw!=='string'||raw.length>24)return null;
  const match=raw.replace(/[ ()-]/g,'').match(/^(?:\+?91|0)?([6-9]\d{9})$/);
  return match?.[1]||null;
}

export function phoneKey(phone:string){
  return crypto.createHmac('sha256',process.env.BENEFIT_SECRET?.trim()||getSigningSecret())
    .update('in-mobile:v1:'+phone).digest('hex');
}

export const generateOtp=()=>String(crypto.randomInt(100000,1000000));

export function hashOtp(code:string,userId:string,phone:string){
  return crypto.createHmac('sha256',getSigningSecret()).update(JSON.stringify(['sms:v2',userId,phone,code])).digest('hex');
}

export function verifyOtpHash(code:string,hash:string,userId:string,phone:string){
  if(!/^\d{6}$/.test(code)||!/^[0-9a-f]{64}$/.test(hash))return false;
  return crypto.timingSafeEqual(Buffer.from(hashOtp(code,userId,phone)),Buffer.from(hash));
}

export async function deliverOtp(phone:string,code:string){
  if(!smsEnabled())throw Error('SMS unavailable');
  const res=await axios.post('https://www.fast2sms.com/dev/bulkV2',
    {variables_values:code,route:'otp',numbers:phone},
    {headers:{authorization:apiKey()},timeout:15000,maxRedirects:0});
  if(res.data?.return!==true)throw Error('SMS refused');
}
