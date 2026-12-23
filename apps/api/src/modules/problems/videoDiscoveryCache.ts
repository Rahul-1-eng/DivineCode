export type VideoMatch={videoId:string;title:string};
type Entry={videos:VideoMatch[];expires:number};
const cache=new Map<string,Entry>();
const inflight=new Map<string,Promise<VideoMatch[]>>();
export function videoDiscoveryKey(raw:unknown){
  if(typeof raw!=='string')return null;
  const q=raw.trim().replace(/\s+/g,' ');
  return q.length>0&&q.length<=240?q.toLowerCase():null;
}
export async function discoverVideos(raw:unknown,fetcher:(q:string)=>Promise<VideoMatch[]>):Promise<VideoMatch[]>{
  const key=videoDiscoveryKey(raw);if(!key)return [];
  const existing=cache.get(key);
  if(existing&&existing.expires>Date.now())return existing.videos;
  if(existing)cache.delete(key);
  const pending=inflight.get(key);if(pending)return pending;
  if(inflight.size>=8)return [];
  const work=Promise.resolve().then(()=>fetcher(String(raw).trim())).then(rows=>{
    const videos=rows.filter(v=>v&&/^[A-Za-z0-9_-]{11}$/.test(v.videoId)&&typeof v.title==='string'&&v.title.trim()).slice(0,6).map(v=>({videoId:v.videoId,title:v.title.slice(0,180)}));
    if(cache.size>=100){
      const first=cache.keys().next();if(!first.done)cache.delete(first.value);
    }
    cache.set(key,{videos,expires:Date.now()+(videos.length?10*60_000:60_000)});
    return videos;
  }).catch(()=>{
    if(cache.size>=100){const first=cache.keys().next();if(!first.done)cache.delete(first.value);}
    cache.set(key,{videos:[],expires:Date.now()+60_000});return [];
  }).finally(()=>inflight.delete(key));
  inflight.set(key,work);return work;
}
