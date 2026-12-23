import axios from 'axios';
import {VideoMatch} from './videoDiscoveryCache';
// Optional, dedicated YouTube Data API key only. A Gemini or other provider key
// is never reused as a video-search credential. Never scrape YouTube HTML.
let calls:number[]=[];
export function videoSearchEnabled(){return Boolean(process.env.YOUTUBE_DATA_API_KEY?.trim());}
export async function officialVideoSearch(query:string):Promise<VideoMatch[]>{
  const key=process.env.YOUTUBE_DATA_API_KEY?.trim();
  if(!key)return [];
  const now=Date.now();calls=calls.filter(t=>t>now-86400000);
  // Conservative process-local limit; the provider enforces the project quota.
  if(calls.length>=60)return [];
  calls.push(now);
  const {data}=await axios.get('https://youtube.googleapis.com/youtube/v3/search',{
    params:{key,part:'snippet',type:'video',q:query,maxResults:6,order:'relevance',videoEmbeddable:'true',safeSearch:'strict'},
    timeout:8000,maxRedirects:0,maxContentLength:512*1024
  });
  return (Array.isArray(data?.items)?data.items:[]).map((item:any)=>({videoId:item?.id?.videoId,title:item?.snippet?.title}))
    .filter((v:any)=>typeof v.videoId==='string'&&typeof v.title==='string');
}
