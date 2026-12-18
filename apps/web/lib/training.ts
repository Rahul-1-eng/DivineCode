import type { CatalogProblem } from '../components/ProblemCatalog';

export type Choices = { target:number; topic:string; size:number; round:number };
export type SetData = {
  problems:CatalogProblem[]; fetchedAt:number; stale:boolean; retry?:CatalogProblem[];
  personalized?:boolean; tried?:number; solved?:number; focus?:{topic:string;tried:number;solved:number}[];
};
export type Entry = { problem:CatalogProblem; saved?:boolean; done?:string; due?:string; stage?:number; note?:string };
export type Notebook = {
  choices:Choices; entries:Record<string,Entry>;
  daily?:{day:string; data:SetData};
};
export function localDay(date=new Date(), offset=0) {
  const d = new Date(date);
  d.setDate(d.getDate()+offset);
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
}

export function notebookKey(user?:{email?:string|null}) {
  const id = (user as {id?:string})?.id || user?.email;
  return 'dc:practice:v1:'+(id || 'guest');
}

export function problemUrl(id:string) {
  const match = /^([1-9]\d{0,4})([A-Z]\d?)$/.exec(id);
  return match ? 'https://codeforces.com/problemset/problem/'+match[1]+'/'+match[2] : undefined;
}

export function readNotebook(key:string):Notebook {
  const blank = {choices:{target:1200,topic:'',size:3,round:0},entries:{}};
  try {
    const data = JSON.parse(localStorage.getItem(key) || 'null');
    if (!data?.choices || !data.entries || typeof data.entries!=='object') return blank;
    for (const entry of Object.values(data.entries) as Entry[]) {
      if (!problemUrl(entry.problem.id) || !Array.isArray(entry.problem.tags)) return blank;
    }
    if (data.daily && !Array.isArray(data.daily.data?.problems)) delete data.daily;
    return data;
  } catch { return blank; }
}

export function record(entry:Entry, action:'save'|'complete'|'review'|'repeat'|'clear', now=new Date()):Entry {
  if (action==='save') return {...entry,saved:!entry.saved};
  if (action==='complete') return {...entry,done:entry.done ? undefined : localDay(now)};
  if (action==='clear') return {...entry,due:undefined,stage:undefined};
  const stage = action==='review' ? 0 : Math.min(3,(entry.stage ?? 0)+1);
  return {...entry,stage,due:localDay(now,[1,3,7,14][stage])};
}
