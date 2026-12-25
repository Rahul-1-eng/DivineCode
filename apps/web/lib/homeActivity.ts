import {ApiError,fetchApiWithRetry} from './api';

export type HomeDay={date:string;count:number;level:number};
export type HomeActivity={username:string;coins:number;rating:number;days:HomeDay[]};
const level=(count:number)=>count===0?0:count===1?1:count<=3?2:count<=5?3:4;
const validDay=(date:unknown):date is string=>typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date+'T00:00:00Z'))&&new Date(date+'T00:00:00Z').toISOString().slice(0,10)===date;

export function normalizeHomeActivity(value:unknown):HomeActivity{
  if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid activity response');
  const data=value as Record<string,unknown>;
  const {username,coins,rating}=data;
  if(typeof username!=='string'||!username.trim()||typeof coins!=='number'||!Number.isFinite(coins)||typeof rating!=='number'||!Number.isFinite(rating))throw new Error('Invalid activity response');
  const counts=new Map<string,number>();
  if(Array.isArray(data.activity)){
    for(const day of data.activity){
      if(!day||!validDay(day.date)||!Number.isSafeInteger(day.count)||day.count<0||counts.has(day.date))throw new Error('Invalid activity day');
      counts.set(day.date,day.count);
    }
  }else if(Array.isArray(data.submissions)){
    // Backward-compatible full profile from an earlier API release.
    for(const entry of data.submissions){
      if(typeof entry?.createdAt!=='string'||!Number.isFinite(Date.parse(entry.createdAt)))throw new Error('Invalid activity submission');
      const date=new Date(entry.createdAt).toISOString().slice(0,10);
      counts.set(date,(counts.get(date)||0)+1);
    }
  }else throw new Error('Invalid activity response');
  const days=Array.from(counts).sort(([a],[b])=>a.localeCompare(b)).map(([date,count])=>({date,count,level:level(count)}));
  return {username,coins,rating,days};
}

export async function loadHomeActivity(signal:AbortSignal):Promise<HomeActivity>{
  const data=await fetchApiWithRetry('/api/v2/profile/me?view=home',{signal,requireVerifiedAuth:true},{maxAttempts:3,timeoutMs:20000,initialDelayMs:2000,maxDelayMs:4000});
  return normalizeHomeActivity(data);
}
export function homeActivityError(error:unknown):string{
  if(error instanceof ApiError&&(error.status===401||error.status===403))return 'Your activity session could not be verified. Sign in again or try again.';
  if(error instanceof ApiError&&error.status===404)return 'Your profile could not be found. Try again or open your profile.';
  return 'Could not load your activity after reconnecting. Your progress has not been changed.';
}
