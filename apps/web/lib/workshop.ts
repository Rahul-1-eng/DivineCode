import {LIMIT,orderedIds} from './contestSelection';

export const WORKSHOP_MINUTES=[15,30,45,60] as const;
export type WorkshopMinutes=typeof WORKSHOP_MINUTES[number];
export type WorkshopClock={remaining:number;endsAt:number|null};

export function workshopMinutes(raw:unknown):WorkshopMinutes|undefined {
  return WORKSHOP_MINUTES.find(value=>String(value)===raw);
}
export function exactWorkshopIds(raw:unknown):string[]|undefined {
  if(typeof raw!=='string'||raw.length>LIMIT*8)return;
  const ids=raw.split(',');
  const valid=orderedIds(ids);
  return ids.length&&ids.length===valid.length&&ids.every((id,i)=>id===valid[i])?valid:undefined;
}
export function workshopPath(raw:unknown,minutes:WorkshopMinutes):string|undefined {
  const ids=exactWorkshopIds(raw);
  if(!ids||!WORKSHOP_MINUTES.includes(minutes))return;
  return '/training?set='+ids.join(',')+'&workshop='+minutes;
}
export function workshopMatches(raw:unknown,returned:unknown[]):boolean {
  const ids=exactWorkshopIds(raw);
  return !!ids&&returned.length===ids.length&&ids.every((id,i)=>id===returned[i]);
}
export const newWorkshopClock=(minutes:WorkshopMinutes):WorkshopClock=>({remaining:minutes*60,endsAt:null});
export function validWorkshopClock(value:unknown,minutes:WorkshopMinutes):WorkshopClock|undefined {
  if(!value||typeof value!=='object')return;
  const {remaining,endsAt}=value as WorkshopClock;
  if(!Number.isInteger(remaining)||remaining<0||remaining>minutes*60)return;
  if(endsAt!==null&&(!Number.isSafeInteger(endsAt)||endsAt<=0||remaining===0))return;
  return {remaining,endsAt};
}
export function workshopRemaining(clock:WorkshopClock,now:number):number {
  return clock.endsAt===null?clock.remaining:Math.max(0,Math.min(clock.remaining,Math.ceil((clock.endsAt-now)/1000)));
}
export function toggleWorkshopClock(clock:WorkshopClock,now:number):WorkshopClock {
  const remaining=workshopRemaining(clock,now);
  return {remaining,endsAt:remaining&&clock.endsAt===null?now+remaining*1000:null};
}
