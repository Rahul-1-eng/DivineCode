import { useEffect, useRef, useState } from 'react';
import {fetchApi} from '../lib/api';
import {normalizePracticeVideos,videoSearchQuery,youtubeId,PracticeVideo} from '../lib/practiceResources';

type State={key:string;phase:'loading'|'ready'|'empty'|'error'|'official-link';videos:PracticeVideo[]};
export default function PracticeVideoPanel({active,title,source,platform,videoUrl}:{active:boolean;title:string;source?:string;platform?:string;videoUrl?:string}){
  const curated=youtubeId(videoUrl), query=videoSearchQuery(title,source,platform);
  const [attempt,retry]=useState(0), [state,setState]=useState<State>(), [selected,select]=useState<string>(), [play,showPlayer]=useState(false);
  const cache=useRef<State>();
  const key=`${query}:${attempt}`;
  useEffect(()=>{
    if(!active||curated||!query)return;
    if(cache.current?.key===key){setState(cache.current);return;}
    const ctrl=new AbortController(); let live=true;
    setState({key,phase:'loading',videos:[]}); select(undefined); showPlayer(false);
    const timer=setTimeout(()=>{if(live){const next:State={key,phase:'error',videos:[]};cache.current=next;setState(next);}ctrl.abort();},25000);
    fetchApi(`/api/v2/proxy/youtube-search?q=${encodeURIComponent(query)}`,{requireAuth:false,signal:ctrl.signal,cache:'no-store'})
      .then(data=>{if(!live||ctrl.signal.aborted)return;const videos=normalizePracticeVideos(data?.videos);const next:State={key,phase:data?.mode==='official-link'?'official-link':videos.length?'ready':'empty',videos};cache.current=next;setState(next);})
      .catch(()=>{if(live&&!ctrl.signal.aborted){const next:State={key,phase:'error',videos:[]};cache.current=next;setState(next);}})
      .finally(()=>clearTimeout(timer));
    return ()=>{live=false;clearTimeout(timer);ctrl.abort();};
  },[active,curated,query,key]);
  const current=state?.key===key?state:undefined;
  const videos=current?.videos||[];
  const id=curated||(selected&&videos.some(x=>x.videoId===selected)?selected:videos[0]?.videoId);
  const chosen=videos.find(x=>x.videoId===id);
  return <div hidden={!active} style={{display:active?'block':'none'}}>
    <h3 style={{margin:'0 0 6px'}}>Video walkthroughs</h3>
    <p style={{color:'var(--text-muted)',lineHeight:1.5,margin:'0 0 14px'}}>Discover lessons for this problem. Search matches are community resources, not verified editorial solutions. Use video guidance for practice after an official contest, not during a live contest that prohibits assistance.</p>
    {!curated&&(!current||current.phase==='loading')&&<p role="status" style={{color:'var(--text-muted)'}}>Finding matching walkthroughs…</p>}
    {id&&<section className="practice-resource-card" aria-label="Selected video">
      <strong>{curated?'Linked video explanation':chosen?.title}</strong>
      {play&&active?<iframe key={id} src={`https://www.youtube-nocookie.com/embed/${id}`} title={chosen?.title||'Problem video explanation'} loading="lazy" referrerPolicy="strict-origin-when-cross-origin" allow="encrypted-media; picture-in-picture" allowFullScreen style={{width:'100%',aspectRatio:'16 / 9',border:0,borderRadius:12,marginTop:12}}/>:<button className="practice-resource-action" onClick={()=>showPlayer(true)} style={{marginTop:12}}>Play video here</button>}
      <p style={{fontSize:13,margin:'10px 0 0',color:'var(--text-muted)'}}>Some creators disable embedded playback. <a href={`https://www.youtube.com/watch?v=${id}`} target="_blank" rel="noopener noreferrer">Open on YouTube ↗</a></p>
    </section>}
    {!curated&&videos.length>1&&<div style={{display:'grid',gap:8,margin:'12px 0'}}>{videos.map(v=><button className="practice-resource-option" key={v.videoId} aria-pressed={v.videoId===id} onClick={()=>{select(v.videoId);showPlayer(false);}}>{v.title}</button>)}</div>}
    {!curated&&current?.phase==='official-link'&&<div role="status" className="practice-resource-card"><strong>Open official video search</strong><p style={{color:'var(--text-muted)'}}>In-page discovery requires a dedicated YouTube Data API key. You can search directly for free, and existing linked walkthroughs still play here.</p></div>}
    {!curated&&current&&(current.phase==='error'||current.phase==='empty')&&<div role="status" className="practice-resource-card"><strong>No video match is currently available.</strong><p style={{margin:'6px 0 10px',color:'var(--text-muted)'}}>Search directly on YouTube or try the discovery service again.</p><button className="practice-resource-option" onClick={()=>retry(n=>n+1)}>Find videos again</button></div>}
    <p><a href={`https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`} target="_blank" rel="noopener noreferrer" style={{color:'var(--accent-primary)',fontWeight:700}}>Search all matching YouTube videos ↗</a></p>
  </div>;
}
