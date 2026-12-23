export type VideoMatch={videoId:string;title:string;thumbnailUrl?:string;channelTitle?:string;publishedAt?:string};

export function safeVideoThumbnail(raw:unknown,id:string):string|undefined{
  if(typeof raw!=='string'||raw.length>512||!/^[A-Za-z0-9_-]{11}$/.test(id))return;
  try{
    const u=new URL(raw);
    if(u.protocol!=='https:'||u.hostname!=='i.ytimg.com'||u.port||u.username||u.password)return;
    if(!new RegExp('^/vi(?:_webp)?/'+id+'/(?:default|mqdefault|hqdefault|sddefault|maxresdefault)\\.(?:jpg|webp)$').test(u.pathname))return;
    return u.origin+u.pathname;
  }catch{return;}
}
const shortText=(raw:unknown,max:number)=>typeof raw==='string'&&raw.trim()?raw.trim().slice(0,max):undefined;
const isoDate=(raw:unknown)=>typeof raw==='string'&&raw.length<=35&&/^\d{4}-\d{2}-\d{2}T/.test(raw)&&Number.isFinite(Date.parse(raw))?new Date(raw).toISOString():undefined;
function normalizeVideo(v:VideoMatch):VideoMatch{
  const thumbnailUrl=safeVideoThumbnail(v.thumbnailUrl,v.videoId);
  const channelTitle=shortText(v.channelTitle,120),publishedAt=isoDate(v.publishedAt);
  return {videoId:v.videoId,title:v.title.trim().slice(0,180),...(thumbnailUrl?{thumbnailUrl}:{}),...(channelTitle?{channelTitle}:{}),...(publishedAt?{publishedAt}:{})};
}
type Entry={videos:VideoMatch[];expires:number};
const cache=new Map<string,Entry>();
const inflight=new Map<string,Promise<VideoMatch[]>>();
export function videoDiscoveryKey(raw:unknown){
  if(typeof raw!=='string')return null;
  const q=raw.trim().replace(/\s+/g,' ');
  return q.length>0&&q.length<=240?q.toLowerCase():null;
}
export async function discoverVideos(raw:unknown,fetcher:(q:string)=>Promise<VideoMatch[]>,sort:'relevance'|'recent'='relevance'):Promise<VideoMatch[]>{
  const queryKey=videoDiscoveryKey(raw);if(!queryKey)return [];
  const key=sort+':'+queryKey;
  const existing=cache.get(key);
  if(existing&&existing.expires>Date.now())return existing.videos;
  if(existing)cache.delete(key);
  const pending=inflight.get(key);if(pending)return pending;
  if(inflight.size>=8)return [];
  const work=Promise.resolve().then(()=>fetcher(String(raw).trim())).then(rows=>{
    const videos=rows.filter(v=>v&&/^[A-Za-z0-9_-]{11}$/.test(v.videoId)&&typeof v.title==='string'&&v.title.trim()).slice(0,6).map(normalizeVideo);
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
