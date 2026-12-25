import {useEffect,useState} from 'react';
import {newWorkshopClock,toggleWorkshopClock,validWorkshopClock,workshopRemaining,WORKSHOP_MINUTES,workshopPath,type WorkshopMinutes} from '../lib/workshop';
import css from './Training.module.css';

export function WorkshopShare({selection}:{selection:string}){
  const [minutes,setMinutes]=useState<WorkshopMinutes>(30);
  const [link,setLink]=useState('');
  const [notice,setNotice]=useState('');
  async function share(){
    const path=workshopPath(selection,minutes);
    if(!path)return;
    const url=location.origin+path;
    setLink(url);
    try{await navigator.clipboard.writeText(url);setNotice('Workshop link copied.');}
    catch{setNotice('Select and copy the link below.');}
  }
  return <details className={css.workshopShare}>
    <summary>Host a timed practice workshop</summary>
    <p>Send this exact set and a suggested duration to classmates. Each participant starts their own timer and solves on Codeforces. No accounts, results or notes are shared.</p>
    <div className={css.actions}><label>Workshop duration<select value={minutes} onChange={e=>{setMinutes(Number(e.target.value) as WorkshopMinutes);setLink('');setNotice('');}}>{WORKSHOP_MINUTES.map(m=><option key={m} value={m}>{m} minutes</option>)}</select></label>
      <button type="button" onClick={share} disabled={!workshopPath(selection,minutes)}>Create workshop link</button></div>
    {notice&&<p role="status">{notice}</p>}
    {link&&<label>Workshop link<input readOnly value={link} onFocus={e=>e.target.select()}/></label>}
  </details>;
}

export function WorkshopSession({storage,ids,minutes,done,total}:{storage:string;ids:string;minutes:WorkshopMinutes;done:number;total:number}){
  const key=storage+':workshop:v1:'+ids+':'+minutes;
  const [clock,setClock]=useState(()=>{try{return validWorkshopClock(JSON.parse(localStorage.getItem(key)||'null'),minutes)||newWorkshopClock(minutes);}catch{return newWorkshopClock(minutes);}});
  const [now,setNow]=useState(Date.now);
  const [stored,setStored]=useState(true);
  function save(next:typeof clock){
    setClock(next);
    try{localStorage.setItem(key,JSON.stringify(next));setStored(true);}catch{setStored(false);}
  }
  useEffect(()=>{
    const sync=(event:StorageEvent)=>{if(event.key!==key)return;try{setClock(validWorkshopClock(JSON.parse(event.newValue||'null'),minutes)||newWorkshopClock(minutes));setNow(Date.now());}catch{}};
    window.addEventListener('storage',sync);
    return()=>window.removeEventListener('storage',sync);
  },[key,minutes]);
  useEffect(()=>{
    if(clock.endsAt===null)return;
    const tick=()=>{const t=Date.now();setNow(t);if(t>=clock.endsAt!)clearInterval(interval);};
    const interval=setInterval(tick,1000);
    tick();
    document.addEventListener('visibilitychange',tick);
    return()=>{clearInterval(interval);document.removeEventListener('visibilitychange',tick);};
  },[clock.endsAt]);
  const seconds=workshopRemaining(clock,now);
  const time=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
  return <section className={css.workshop} aria-labelledby="workshop-title">
    <div><small>SHARED PRACTICE · UNRATED</small><h2 id="workshop-title">Workshop workspace</h2>
      <p>{total} problems · {minutes}-minute session. Try independently, then compare approaches with your group.</p>
      <p>{done} of {total} problems marked done in your personal notebook (including past attempts).</p>
      <progress value={done} max={total} aria-label="Personal notebook completion"/>
    </div>
    <div className={css.workshopTimer}>
      <small>YOUR PRIVATE TIMER</small><div className={css.workshopTime} role="timer" aria-label="Workshop time remaining">{time}</div>
      <div className={css.actions}><button type="button" className={css.primary} disabled={!seconds} onClick={()=>{const t=Date.now();setNow(t);save(toggleWorkshopClock(clock,t));}}>{!seconds?'Time elapsed':clock.endsAt!==null?'Pause workshop timer':seconds===minutes*60?'Start workshop timer':'Resume workshop timer'}</button>
      <button type="button" onClick={()=>{setNow(Date.now());save(newWorkshopClock(minutes));}}>Reset timer</button></div>
      {!seconds&&<p role="status">Time is up. Keep solving or discuss your attempts. No submission or rating changes automatically.</p>}
      {!stored&&<p role="alert">Browser storage unavailable; your timer may reset on reload.</p>}
      <p>Optional and self-paced. Not a synchronized contest clock or verified score.</p>
    </div>
  </section>;
}
