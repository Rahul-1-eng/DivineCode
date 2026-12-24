import { useEffect,useId,useRef,useState } from 'react';
import { contestCover, remoteContestCover, CoverInput, CoverMotif } from '../lib/contestCover';
import {fetchApiResponse,getApiBaseUrlForClient} from '../lib/api';
import {MAX_CONTEST_COVER_BYTES,coverDataSource} from '../lib/localRaster';
import styles from './ContestCover.module.css';

function Mark({ motif }: { motif: CoverMotif }) {
  if (motif === 'graph') return <g strokeLinecap="round" strokeLinejoin="round"><path d="M-62 20 -25-44 37-28 63 30 5 47 -62 20M-25-44 5 47M37-28 5 47M-62 20 37-28" fill="none" stroke="currentColor" strokeWidth="2" opacity=".66"/>{[[-62,20],[-25,-44],[37,-28],[63,30],[5,47]].map(([x,y],i)=><circle key={i} cx={x} cy={y} r={i===1?11:8} fill={i===1?'#f8fafc':'currentColor'} opacity={i===1?1:.9}/>)}</g>;
  if (motif === 'sequence') return <g stroke="currentColor" strokeLinecap="round"><path d="M-68 49h136" strokeWidth="2" opacity=".5"/>{[22,42,35,67,54,88].map((h,i)=><rect key={i} x={-63+i*22} y={46-h} width="15" height={h} rx="3" fill="currentColor" stroke="none" opacity={i===5?1:.35+i*.1}/>)}<path d="M-65 12 -43-9 -21-2 1-30 23-16 45-45" fill="none" stroke="#f8fafc" strokeWidth="2.2" opacity=".85"/></g>;
  if (motif === 'circuit') return <g stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"><rect x="-30" y="-30" width="60" height="60" rx="9" fill="currentColor" fillOpacity=".12"/><path d="M-10-30v-21h-29M10-30v-31h40M30-10h25v-28M30 10h36v31M10 30v25h-29M-10 30v14h-53M-30 10h-31v15M-30-10h-45v-26" fill="none"/><path d="m2-20-14 23H3l-5 17 17-25H0Z" fill="#f8fafc" stroke="none"/></g>;
  if (motif === 'grid') return <g>{Array.from({length:20},(_,i)=><rect key={i} x={-64+(i%5)*26} y={-45+Math.floor(i/5)*25} width="19" height="18" rx="4" fill="currentColor" opacity={[1,6,11,12,13,18].includes(i) ? .95 : .22}/>) }<path d="M-29-36v50h52v25" stroke="#f8fafc" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none" opacity=".8"/></g>;
  if (motif === 'mixed') return <g stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle r="46" fill="none" opacity=".48"/><circle r="33" fill="currentColor" fillOpacity=".08"/><path d="M-18-9 -28 0 -18 9M18-9 28 0 18 9M6-17 -6 17" stroke="#f8fafc" strokeWidth="3.5" fill="none"/><path d="M-46 0h-16M0-46v-16M46 0h16M0 46v16" strokeWidth="2"/><circle cx="-62" r="5" fill="currentColor"/><circle cy="-62" r="5" fill="currentColor"/><circle cx="62" r="5" fill="currentColor"/><circle cy="62" r="5" fill="currentColor"/></g>;
  return <g fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><path d="M-29-40h-14v25q0 15-16 15 16 0 16 15v25h14M29-40h14v25q0 15 16 15-16 0-16 15v25H29"/><path d="M-11 12 8-12" stroke="#f8fafc"/><circle cx="-9" cy="-12" r="4" fill="#f8fafc" stroke="none"/><circle cx="9" cy="12" r="4" fill="#f8fafc" stroke="none"/></g>;
}

const palette = {
  arena: ['#091a35','#1a4067','#70d9ed'], official: ['#181c3a','#3e3658','#f6cf86'],
  community: ['#1c163a','#403b76','#c3b6ff'], practice: ['#082f3b','#175363','#7ee5ce'],
} as const;
export default function ContestCover({ contest, arena = false, large=false, preview }: { contest: CoverInput; arena?: boolean; large?:boolean; preview?:string }) {
  const style = contestCover(contest, arena);
  const uid = 'contest-'+useId().replace(/:/g,'');
  const [start,end,accent] = palette[style.kind];
  const cx = 280 + style.variant*9;
  const local=coverDataSource(preview);
  const remote=arena||local?undefined:remoteContestCover(contest);
  return <div className={arena||large?styles.hero:styles.cover} data-contest-cover={style.kind} data-cover-motif={style.motif} data-cover-variant={style.variant} aria-hidden="true">
    <svg viewBox="0 0 480 150" preserveAspectRatio="xMidYMid slice" focusable="false" aria-hidden="true">
      <defs><linearGradient id={uid+'bg'} x1="0" y1="0" x2="1" y2="1"><stop stopColor={start}/><stop offset="1" stopColor={end}/></linearGradient><pattern id={uid+'dots'} width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill={accent} opacity=".17"/></pattern></defs>
      <rect width="480" height="150" fill={'url(#'+uid+'bg)'}/><rect width="480" height="150" fill={'url(#'+uid+'dots)'}/>
      <g stroke={accent} fill="none" opacity=".2" strokeWidth="1.2"><circle cx={cx} cy="74" r="84"/><circle cx={cx} cy="74" r="96" strokeDasharray="4 6"/><path d={'M0 '+(110-style.variant*4)+'h115l36-36h53M480 30h-48l-23 24h-26'}/></g>
      <g transform={'translate('+cx+' 75)'} style={{color:accent}}><Mark motif={style.motif}/></g>
      <g fill={accent}><rect x="22" y="22" width="39" height="3" rx="1.5" opacity=".85"/><rect x="22" y="30" width="24" height="2" rx="1" opacity=".43"/>{Array.from({length:4},(_,i)=><circle key={i} cx={26+i*10} cy="126" r="2.3" opacity={i === style.variant%4 ? .95 : .28}/>)}</g>
      <path d="M454 125v-10h10M454 125h10v-10" stroke={accent} fill="none" opacity=".6"/>
    </svg>
    {local?<CoverRaster key={local} directSource={local}/>:remote?<CoverRaster key={remote.path+':'+remote.private} resource={remote}/>:null}
  </div>;
}
function CoverRaster({directSource,resource}:{directSource?:string;resource?:{path:string;private:boolean}}){
 const root=useRef<HTMLSpanElement>(null);
 const [source,setSource]=useState(directSource||(!resource?.private&&resource?getApiBaseUrlForClient()+resource.path:''));
 const [loaded,setLoaded]=useState(false),[failed,setFailed]=useState(false);
 useEffect(()=>{
  if(!resource?.private)return;
  const ctrl=new AbortController();let objectUrl='',observer:IntersectionObserver|undefined,started=false;
  async function load(){
   if(started||ctrl.signal.aborted)return;started=true;observer?.disconnect();
   try{
    const response=await fetchApiResponse(resource!.path,{signal:ctrl.signal,cache:'no-store'});
    if(!response.ok||!['image/png','image/jpeg'].includes(response.headers.get('content-type')?.split(';')[0]||''))return;
    const blob=await response.blob();
    if(blob.size>MAX_CONTEST_COVER_BYTES||ctrl.signal.aborted)return;
    objectUrl=URL.createObjectURL(blob);setSource(objectUrl);
   }catch{/* generated cover remains */}
  }
  if(typeof IntersectionObserver==='undefined'||!root.current)void load();
  else{observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))void load();},{rootMargin:'160px'});observer.observe(root.current);}
  return()=>{ctrl.abort();observer?.disconnect();if(objectUrl)URL.revokeObjectURL(objectUrl);};
 },[resource?.path,resource?.private]);
 return <span className={styles.raster} ref={root}>{source&&!failed&&<img src={source} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onLoad={()=>setLoaded(true)} onError={()=>setFailed(true)} data-custom-cover={loaded?'loaded':'pending'} style={{opacity:loaded?1:0}}/>}</span>;
}
