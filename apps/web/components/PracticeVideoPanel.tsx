import { useEffect, useRef, useState } from 'react';
import {fetchApi} from '../lib/api';
import VideoThumbnail from './VideoThumbnail';
import thumb from './VideoThumbnail.module.css';
import {normalizePracticeVideos,videoSearchQuery,youtubeId,PracticeVideo} from '../lib/practiceResources';

type State={key:string;phase:'loading'|'ready'|'empty'|'error'|'official-link';videos:PracticeVideo[]};
export default function PracticeVideoPanel({active,title,source,platform,videoUrl,discoveryQuery,recent=false}:{active:boolean;title:string;source?:string;platform?:string;videoUrl?:string;discoveryQuery?:string;recent?:boolean}){
  const curated=youtubeId(videoUrl), query=discoveryQuery||videoSearchQuery(title,source,platform);
  const [attempt,retry]=useState(0), [state,setState]=useState<State>(), [selected,select]=useState<string>(), [playingId,setPlayingId]=useState<string>();
  const cache=useRef<State>();
  const key=`${query}:${attempt}:${recent}`;
  useEffect(()=>{
    if(!active||curated||!query)return;
    if(cache.current?.key===key){setState(cache.current);return;}
    const ctrl=new AbortController(); let live=true;
    setState({key,phase:'loading',videos:[]}); select(undefined); setPlayingId(undefined);
    const timer=setTimeout(()=>{if(live){const next:State={key,phase:'error',videos:[]};cache.current=next;setState(next);}ctrl.abort();},25000);
    fetchApi(`/api/v2/proxy/youtube-search?q=${encodeURIComponent(query)}${recent?'&sort=recent':''}`,{requireAuth:false,signal:ctrl.signal,cache:'no-store'})
      .then(data=>{if(!live||ctrl.signal.aborted)return;const videos=normalizePracticeVideos(data?.videos);const next:State={key,phase:data?.mode==='official-link'?'official-link':videos.length?'ready':'empty',videos};cache.current=next;setState(next);})
      .catch(()=>{if(live&&!ctrl.signal.aborted){const next:State={key,phase:'error',videos:[]};cache.current=next;setState(next);}})
      .finally(()=>clearTimeout(timer));
    return ()=>{live=false;clearTimeout(timer);ctrl.abort();};
  },[active,curated,query,key]);
  const current=state?.key===key?state:undefined;
  const videos=current?.videos||[];
  const id=curated||(selected&&videos.some(x=>x.videoId===selected)?selected:videos[0]?.videoId);
  const chosen=videos.find(x=>x.videoId===id);
  const meta=chosen&&[chosen.channelTitle,chosen.publishedAt].filter(Boolean).join(' · ');
  useEffect(()=>{setPlayingId(undefined);},[query,curated,active,recent]);
  return <div hidden={!active} style={{display:active?'block':'none'}}>
    <h3 style={{margin:'0 0 6px'}}>{discoveryQuery?(recent?'Recent tutorials':'Matching tutorials'):'Video walkthroughs'}</h3>
    <p style={{color:'var(--text-muted)',lineHeight:1.5,margin:'0 0 14px'}}>{discoveryQuery?'Public YouTube matches are not vetted by DivineCode or automatically published to the community. Choose a tutorial to preview.':'Discover lessons for this problem. Search matches are community resources, not verified editorial solutions. Use video guidance for practice after an official contest, not during a live contest that prohibits assistance.'}</p>
    {!curated&&(!current||current.phase==='loading')&&<p role="status" style={{color:'var(--text-muted)'}}>Finding matching walkthroughs…</p>}
    {id&&<section className={thumb.card} aria-label="Selected video">
      <strong>{curated?'Linked video explanation':chosen?.title}</strong>
      {meta&&<span className={thumb.metadata}>{meta}</span>}
      {playingId===id&&active?<iframe key={id} src={`https://www.youtube-nocookie.com/embed/${id}`} title={chosen?.title||'Problem video explanation'} loading="lazy" referrerPolicy="strict-origin-when-cross-origin" allow="encrypted-media; picture-in-picture" allowFullScreen style={{width:'100%',aspectRatio:'16 / 9',border:0,borderRadius:12,marginTop:12}}/>:<button type="button" className={thumb.play} aria-label="Play video here" onClick={()=>setPlayingId(id)}><VideoThumbnail id={id} src={chosen?.thumbnailUrl}/><span className={thumb.label}>▶ Play video here</span></button>}
      <p style={{fontSize:13,margin:'10px 0 0',color:'var(--text-muted)'}}>Some creators disable embedded playback. <a href={`https://www.youtube.com/watch?v=${id}`} target="_blank" rel="noopener noreferrer">Open on YouTube ↗</a></p>
    </section>}
    {!curated&&videos.length>1&&<div style={{display:'grid',gap:8,margin:'12px 0'}}>{videos.map(v=><button className={thumb.option+' '+thumb.result} key={v.videoId} aria-pressed={v.videoId===id} onClick={()=>{select(v.videoId);setPlayingId(undefined);}}><VideoThumbnail id={v.videoId} src={v.thumbnailUrl} compact/><span className={thumb.resultText}>{v.title}<span className={thumb.metadata}>{[v.channelTitle,v.publishedAt].filter(Boolean).join(' · ')}</span></span></button>)}</div>}
    {!curated&&current?.phase==='official-link'&&<div role="status" className={thumb.card}><strong>Open official video search</strong><p style={{color:'var(--text-muted)'}}>In-page discovery is not configured yet. You can search directly for free, and existing linked walkthroughs still play here.</p></div>}
    {!curated&&current&&(current.phase==='error'||current.phase==='empty')&&<div role="status" className={thumb.card}><strong>No video match is currently available.</strong><p style={{margin:'6px 0 10px',color:'var(--text-muted)'}}>Search directly on YouTube or try the discovery service again.</p><button className={thumb.option} onClick={()=>retry(n=>n+1)}>Find videos again</button></div>}
    <p><a href={`https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`} target="_blank" rel="noopener noreferrer" style={{color:'var(--accent-primary)',fontWeight:700}}>Search all matching YouTube videos ↗</a></p>
  </div>;
}
