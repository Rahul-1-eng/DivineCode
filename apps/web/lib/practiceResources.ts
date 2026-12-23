const sourceHosts = new Set(['codeforces.com','www.codeforces.com','leetcode.com','www.leetcode.com','atcoder.jp','www.codechef.com','codechef.com','cses.fi','open.kattis.com','www.spoj.com','spoj.com','hackerrank.com','www.hackerrank.com']);
const videoId = /^[A-Za-z0-9_-]{11}$/;
export function safeProblemSource(raw: unknown): string | undefined {
  if(typeof raw !== 'string' || raw.length > 2048) return;
  try { const u = new URL(raw); if(u.protocol !== 'https:' || u.username || u.password || u.port || !sourceHosts.has(u.hostname)) return; return u.href; } catch { return; }
}
export function youtubeId(raw: unknown): string | undefined {
  if(typeof raw !== 'string' || raw.length > 2048) return;
  try {
    const u=new URL(raw); if(u.protocol !== 'https:' || u.username || u.password || u.port) return;
    const host=u.hostname, parts=u.pathname.split('/').filter(Boolean);
    let value: string | null | undefined;
    if(host==='youtu.be') value=parts.length===1?parts[0]:undefined;
    else if(['youtube.com','www.youtube.com','m.youtube.com'].includes(host)) value=u.pathname==='/watch'?u.searchParams.get('v'):parts.length===2&&['embed','shorts','v'].includes(parts[0])?parts[1]:undefined;
    else if(['youtube-nocookie.com','www.youtube-nocookie.com'].includes(host)) value=parts.length===2&&parts[0]==='embed'?parts[1]:undefined;
    return value&&videoId.test(value)?value:undefined;
  } catch { return; }
}
export function videoSearchQuery(title: string, source?: string, platform?: string): string {
  const clean=title.replace(/\s+/g,' ').trim().slice(0,180);
  const safe=safeProblemSource(source);
  if(safe){const u=new URL(safe); if(['codeforces.com','www.codeforces.com'].includes(u.hostname)){
    const p=u.pathname.match(/^\/(?:problemset\/problem\/(\d+)\/([A-Za-z0-9]+)|contest\/(\d+)\/problem\/([A-Za-z0-9]+))\/?$/);
    if(p)return `Codeforces ${p[1]||p[3]}${p[2]||p[4]} ${clean} solution explanation`;
  }}
  const normalized=(platform||'').replace(/[^A-Za-z0-9 -]/g,' ').trim().slice(0,32);
  return [normalized,clean,'algorithm solution explanation'].filter(Boolean).join(' ');
}
export function problemHasNativeText(html: string): boolean {
  const plain=html.replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/\s+/g,' ').trim();
  return plain.length>10&&!/^(Original Problem Required|Codeforces Problem Codeforces Cloudflare protection blocked|Scraping Blocked|Description formatting failed|External Problem View statement at:)/i.test(plain)&&!/^(view|open|read) (the )?(original |external )?problem( here| statement)?[.!↗ ]*$/i.test(plain);
}
export type PracticeVideo = {videoId:string; title:string};
export function normalizePracticeVideos(raw: unknown): PracticeVideo[] {
  if(!Array.isArray(raw))return [];
  const results:PracticeVideo[]=[],seen=new Set<string>();
  for(const item of raw.slice(0,30)){
    if(!item || typeof item.videoId!=='string'||!videoId.test(item.videoId)||typeof item.title!=='string'||!item.title.trim()||seen.has(item.videoId))continue;
    seen.add(item.videoId);results.push({videoId:item.videoId,title:item.title.trim().slice(0,180)});
    if(results.length===6)break;
  } return results;
}

export function comparePracticeOutput(actual:string,expected:string){
  const normalize=(s:string)=>s.replace(/\r\n/g,'\n').split('\n').map(line=>line.trimEnd()).join('\n').trimEnd();
  return normalize(actual)===normalize(expected);
}
export function practiceNoteKey(problem:string|undefined,status:string,userId:unknown){
  if(!problem||status==='loading')return null;
  if(status==='authenticated'&&(typeof userId!=='string'||!userId))return null;
  return 'dc:practice-notes:v2:'+encodeURIComponent(status==='authenticated'?String(userId):'guest')+':'+encodeURIComponent(problem);
}
export function parsePracticeNotes(raw:string|null){
  try{
    const data=JSON.parse(raw||'[]');
    if(!Array.isArray(data))return [];
    return data.filter(p=>p&&typeof p.author==='string'&&typeof p.message==='string'&&typeof p.timestamp==='string').slice(-100).map(p=>({author:'You',message:p.message.slice(0,2000),timestamp:p.timestamp.slice(0,80)}));
  }catch{return [];}
}
