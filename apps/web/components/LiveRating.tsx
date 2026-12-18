import {useEffect,useRef,useState} from 'react';
import {fetchApi} from '../lib/api';
import css from './LiveRating.module.css';

type Projection={state:'live';before:number;after:number;delta:number;rank:number;curve:number[];community:boolean;
  opponents:number;wins:number;draws:number;expected:number;asOf:string};
type Snapshot=Projection|{state:'waiting'|'frozen'|'judging'|'unrated'|'final'};
const signed=(n:number)=>n>0?'+'+n:String(n);
const statuses={waiting:'Waiting for the first standings.',frozen:'Standings frozen. Predictions resume when the board opens.',
  judging:'Waiting for the last verdicts.',final:'Results are ready.',unrated:'Practice round. Ratings stay unchanged.'};

export default function LiveRating({id,revision}:{id:string;revision:number}){
  const [result,setResult]=useState<Snapshot>();
  const [series,setSeries]=useState<Projection[]>([]);
  const [rank,setRank]=useState(0);
  const [failed,setFailed]=useState(false);
  const [retry,setRetry]=useState(0);
  const schedule=useRef<()=>void>();
  useEffect(()=>{
    setSeries([]);
    setResult(undefined);
    setRank(0);
    setFailed(false);
    const controller=new AbortController();
    let running=false;
    async function refresh(){
      if(running||document.hidden)return;
      running=true;
      try{
        const next:Snapshot=await fetchApi('/api/v2/competition/'+encodeURIComponent(id)+'/live-rating',
          {signal:controller.signal,cache:'no-store'});
        if(controller.signal.aborted)return;
        setResult(next);
        setFailed(false);
        if(next.state==='live') setSeries(prev=>{
          const last=prev[prev.length-1];
          return last && last.rank===next.rank && last.after===next.after ? prev : [...prev.slice(-39),next];
        });
        else setSeries([]);
      }catch{if(!controller.signal.aborted)setFailed(true);}
      finally{running=false;}
    }
    let pending:ReturnType<typeof setTimeout>|undefined;
    schedule.current=()=>{
      if(pending===undefined) pending=setTimeout(()=>{
        pending=undefined;
        if(running)schedule.current?.();
        else void refresh();
      },1600);
    };
    void refresh();
    const poll=setInterval(refresh,20000);
    window.addEventListener('online',refresh);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{controller.abort();schedule.current=undefined;clearTimeout(pending);clearInterval(poll);window.removeEventListener('online',refresh);document.removeEventListener('visibilitychange',refresh);};
  },[id,retry]);
  useEffect(()=>{if(revision)schedule.current?.();},[revision]);

  if(failed) return <div className={css.panel} role="status">Prediction offline. <button onClick={()=>setRetry(n=>n+1)}>Try again</button></div>;
  if(!result || result.state!=='live') return <div className={css.panel} role="status">
    {!result?'Checking standings…':result.state==='final'?<a href={'/contests/'+id+'/final'}>Open final scorecard</a>:statuses[result.state]}</div>;
  const {before,after,delta,curve,opponents}=result;
  const target=Math.min(rank || result.rank,curve.length);
  const points=[before,...series.map(p=>p.after)];
  const min=Math.min(...points)-2,max=Math.max(...points)+2;
  const y=(v:number)=>56-(v-min)*52/(max-min);
  const x=(i:number)=>4+i*232/Math.max(1,points.length-1);
  const previous=series[series.length-2];
  const movement=previous?previous.rank-result.rank:0;
  const milestone=(Math.floor(before/100)+1)*100;
  return <section aria-label="Live rating" className={css.panel}>
    <div className={css.row}>
      <div>
        <small>{result.community?'Community':'Official'} Elo · Live estimate</small>
        <div className={css.delta} aria-live="polite">{before} → {after} <strong style={{color:delta>0?'var(--tone-positive,#4ade80)':delta<0?'var(--tone-danger,#f87171)':'var(--text-muted)'}}>{signed(delta)}</strong></div>
        <small>{opponents?Math.max(0,milestone-after)+' points to '+milestone:'Waiting for an opponent'}</small>
      </div>
      <div>
        <small>Current place</small>
        <div className={css.delta}>#{result.rank} / {curve.length} {movement!==0 && <small>{movement>0?'↑':'↓'} {Math.abs(movement)}</small>}</div>
        <small>Top {Math.ceil(1000*result.rank/curve.length)/10}% · {new Date(result.asOf).toLocaleTimeString()}</small>
      </div>
      <svg viewBox="0 0 240 60" role="img" aria-label={'Estimated Elo during this visit, '+points.join(', ')}>
        <path d={'M0 '+y(before)+'H240'} stroke="var(--text-muted)" strokeDasharray="3 4" opacity=".55"/>
        <polyline points={points.map((v,i)=>x(i)+','+y(v)).join(' ')} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round"/>
        <circle cx={x(points.length-1)} cy={y(after)} r="3.5" fill="currentColor"/>
      </svg>
    </div>
    <details><summary>How would a different finish affect me?</summary>
      <label>Finish at #{target} <input type="range" aria-label="Hypothetical finish" min={1} max={curve.length} value={target} onChange={e=>setRank(+e.target.value)}/></label>
      <strong> {before+curve[target-1]} ({signed(curve[target-1])})</strong>
      <p>Against {opponents} opponents, your result counts as {result.wins+result.draws/2} wins including ties. Expected wins are {result.expected.toFixed(2)}. Teammates are excluded.</p>
      <small>The slider assumes a finish without ties. Only the finalized result changes your rating.</small>
    </details>
  </section>;
}
