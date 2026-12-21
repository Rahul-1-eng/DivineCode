import {useEffect,useState} from 'react';
import type {Drill,Frame} from '../lib/brahmastras';
import s from './Brahmastras.module.css';

const stations=[[31,105],[121,39],[121,171],[214,105],[308,39],[308,171],[405,105]];
function RailMap({problem,frame}:{problem:Drill;frame?:Frame}){
  const names='ABCDEFG';
  return <svg viewBox="0 0 436 210" role="img" className={s.rail}
    aria-label={'Train connections: '+problem.edges!.map(([a,b])=>names[a]+' to '+names[b]).join(', ')}>
    {problem.edges!.map(([a,b])=><line key={a+'-'+b} x1={stations[a][0]} y1={stations[a][1]} x2={stations[b][0]} y2={stations[b][1]} stroke="currentColor" strokeWidth={2.5} opacity=".6"/>)}
    {stations.map(([x,y],i)=>{
      const seen=(frame?.values?.[i]??-1)>=0;
      return <g key={i} transform={'translate('+x+' '+y+')'} data-active={frame?.active.includes(i)}>
        <circle r="21" strokeWidth="2" stroke={seen?'var(--accent-primary)':'currentColor'}/>
        <text y="6" textAnchor="middle">{names[i]}</text>
        {seen&&<text x="0" y={y>140?-27:37} textAnchor="middle">{frame!.values![i]}</text>}
      </g>;
    })}
  </svg>;
}
export default function AstraBoard({problem,trace}:{problem:Drill;trace:boolean}){
  const [step,seek]=useState(0);
  const [playing,play]=useState(false);
  const last=problem.frames.length-1;
  const frame=trace?problem.frames[step]:undefined;
  useEffect(()=>{
    if(!playing||!trace)return;
    if(step===last){play(false);return;}
    const timer=setTimeout(()=>seek(step+1),2400);
    const stop=()=>{if(document.hidden)play(false);};
    document.addEventListener('visibilitychange',stop);
    return ()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',stop);};
  },[playing,trace,step,last]);
  function move(n:number){play(false);seek(n);}
  return <div className={s.board}>
    {problem.edges?<RailMap problem={problem} frame={frame}/>:<>
      <ol className={s.cells} aria-label="Numbers in order">
        {problem.cells.map((value,i)=><li key={i} data-active={frame?.active.includes(i)}>
          <small>{i+1}</small><b>{value}</b>
          {frame?.values&&<strong>{frame.values[i]??'·'}</strong>}
        </li>)}
      </ol>
      {frame?.values&&<small>{problem.id==='dp'?'Best through each day':'Running total'}</small>}
    </>}
    {frame&&<>
      <div className={s.controls}>
        <button onClick={()=>move(step-1)} disabled={step===0} aria-label="Previous step">←</button>
        <button onClick={()=>{if(step===last)seek(0);play(!playing);}}>{playing?'Pause':step===last?'Replay':'Play'}</button>
        <button onClick={()=>move(step+1)} disabled={step===last} aria-label="Next step">→</button>
        <input type="range" aria-label="Walkthrough step" min={1} max={last+1} value={step+1} onChange={e=>move(Number(e.target.value)-1)}/>
        <span>{step+1} / {last+1}</span>
      </div>
      <p aria-live={playing?'off':'polite'}>{frame.text}</p>
    </>}
  </div>;
}
