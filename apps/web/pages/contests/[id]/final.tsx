import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { useSession } from 'next-auth/react';
import { fetchApi } from '../../../lib/api';
import FeedbackModal from '../../../components/FeedbackModal';
import {reviewAttempts, adviceFor} from '../../../lib/contestReview';
import css from '../../../components/Training.module.css';

type Result = {
  communityRated:boolean; contestName:string; date:string; team:boolean; rank:number|null; solved:number; individualSolved:number;
  score:number; penalty:number; coins:number|null; ratingBefore:number|null; ratingAfter:number|null;
  ratingStatus:'rated'|'organizer'|'unofficial'|'unrated'|'missing';
  missed:string[]; fromRoom?:boolean;
  earlierAttempts?:boolean;
  replay?:{minute:number;label:string;verdict:string}[];
};

function signed(n:number) { return n>0 ? '+'+n : String(n); }

function Replay({attempts,earlier}:{attempts:NonNullable<Result['replay']>;earlier?:boolean}){
  const [index,select]=useState(attempts.length-1);
  const current=attempts[index]||attempts[attempts.length-1];
  const review=reviewAttempts(attempts);
  const tip=adviceFor(current.verdict);
  return <section className={css.panel} style={{marginTop:20}}>
    <h2>Your submission timeline</h2>
    <p>{earlier?'Last 120 attempts. ':''}Move the slider to review your verdicts in order. Only your own attempts appear here.</p>
    <div className={css.actions}>
      <strong>{review.atFirst} accepted {earlier?'on first visible try':'on first try'}</strong>
      <span>{review.recovered} solved after a setback</span>
      <span>{review.open.length} to revisit</span>
    </div>
    <div aria-hidden="true" style={{display:'flex',alignItems:'end',gap:2,height:38}}>
      {attempts.map((a,i)=><span key={i} style={{flex:1,height:a.verdict==='ACCEPTED'?34:16,borderRadius:3,
        background:a.verdict==='ACCEPTED'?'var(--tone-positive,#36a981)':'var(--text-muted)',
        opacity:i===index?1:.42,outline:i===index?'2px solid var(--text-main)':'none'}}/>)}
    </div>
    <input aria-label="Submission number" style={{width:'100%',margin:'16px 0'}} type="range"
      min={1} max={attempts.length} value={index+1} disabled={attempts.length===1} onChange={e=>select(+e.target.value-1)}/>
    <div aria-live="polite">Attempt {index+1} of {attempts.length} · Minute {current.minute} · <strong>{current.label} · {current.verdict.replace(/_/g,' ').toLowerCase()}</strong></div>
    <div className={css.debrief}>
      <strong>Next practice step</strong>
      <p>{tip.message}</p>
      {tip.pattern&&<a href={'/brahmastras?pattern='+tip.pattern}>Try a related drill →</a>}
      {review.open.length>0&&<div className={css.actions}>
        <span>Jump to the last attempt on</span>
        {review.open.map(i=><button key={i} aria-pressed={index===i} onClick={()=>select(i)}>{attempts[i].label}</button>)}
      </div>}
    </div>
  </section>;
}

export default function ContestResults() {
  const router = useRouter();
  const id = typeof router.query.id==='string' ? router.query.id : '';
  const {data:session,status} = useSession();
  const [result,setResult] = useState<Result>();
  const [error,setError] = useState('');
  const [reload,setReload] = useState(0);
  const link = '/contests/'+encodeURIComponent(id);
  useEffect(()=>{
    if (status==='unauthenticated') {router.replace('/signin');return;}
    setResult(undefined);
    setError('');
    if (!id || status!=='authenticated') return;
    const abort = new AbortController();
    const options={signal:abort.signal,cache:'no-store' as const};
    let timer:ReturnType<typeof setTimeout>|undefined;
    async function load(attempt=0){
      try{
        const data=await fetchApi('/api/v2/training/results/'+encodeURIComponent(id),options);
        if(!Array.isArray(data?.missed) || !data.ratingStatus)throw new Error('Missing result details.');
        if(!abort.signal.aborted)setResult(data);
      }catch(e:any){
        if(abort.signal.aborted)return;
        if(e.status===409 && attempt<6){
          setError('The judge is finishing your contest. Checking again shortly…');
          timer=setTimeout(()=>{if(!abort.signal.aborted)void load(attempt+1);},5000);
          return;
        }
        if([404,502,503,504].includes(e.status)){
          try{
            const room=await fetchApi('/api/v2/contests/'+encodeURIComponent(id),options);
            const me=room?.viewerMember;
            const standing=room?.standings?.find((r:any)=>r.memberId===me?.id);
            if(!abort.signal.aborted && room?.id===id && room.status==='ENDED' && room.resultsReady &&
              me?.isOfficial && standing?.rank && (!room.isRated || (Number.isInteger(me.ratingBefore) && Number.isInteger(me.ratingAfter)))){
              setError('');
              setResult({contestName:room.title,date:room.endTime,team:!!me.teamId,rank:standing.rank,score:standing.score,
                solved:standing.solved,individualSolved:standing.individualSolved,penalty:standing.penalty,coins:me.coinsEarned,
                ratingStatus:room.isRated?'rated':'unrated',ratingBefore:room.isRated?me.ratingBefore:null,
                ratingAfter:room.isRated?me.ratingAfter:null,communityRated:room.communityRated,missed:[],fromRoom:true});
              return;
            }
          }catch{}
        }
        if(!abort.signal.aborted)setError(e.message||'Unable to reach the results service.');
        return;
      }
      if(!abort.signal.aborted)setError('');
    }
    void load();
    return ()=>{clearTimeout(timer);abort.abort();};
  },[id,status,session?.user?.email,reload,router]);
  const before=result?.ratingBefore, after=result?.ratingAfter;
  return <main className={css.wrap} style={{maxWidth:910}}>
    <nav><a href="/">DivineCode</a><a href={link}>Back to contest</a><a href="/profile">My profile</a></nav>
    {error ? <section className={css.panel}><h1>{error.startsWith('The judge')?'Processing results':'Results unavailable'}</h1><p role="alert">{error} <a href="/status" target="_blank" rel="noreferrer">Check connection ↗</a></p>
      <button onClick={()=>setReload(n=>n+1)}>Retry</button></section> : !result ? <p role="status">Loading contest results…</p> :
    <>
      <section className={css.panel}>
        <small>Final standings · {new Date(result.date).toLocaleDateString()}</small>
        <h1>{result.contestName}</h1>
        {before!=null && after!=null ? <>
          <p>{result.communityRated?'Community':'Official'} rating</p>
          <strong style={{fontSize:'clamp(26px,5vw,46px)'}}>{before} → {after} ({signed(after-before)})</strong>
          {before===after && <p>Your Elo stayed the same. A contest with no eligible opponents or a result close to your expected score can give a zero change.</p>}
        </> : <p>{result.ratingStatus==='unrated' ? 'This contest was unrated. Your global rating stays the same.'
          : result.ratingStatus==='organizer' ? 'You organized this contest. Organizers outside a competing team do not receive a rating.'
          : result.ratingStatus==='unofficial' ? 'Only official competitors receive a rating for this contest.'
          : 'No rating was recorded for this entry. Contact the organizer if you expected a rated result.'}</p>}
        {result.rank!=null && <dl style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(125px,1fr))',gap:10}}>
          {[[result.team?'Team rank':'Contest rank',result.rank?'#'+result.rank:'Unranked'],
            ['Problems solved',result.solved],['Contest points',result.score],['Penalty',result.penalty],
            ['Coin change',result.coins==null?'—':signed(result.coins)]].map(([label,value])=>
            <div key={label} style={{padding:14,background:'var(--bg-card)',borderRadius:12}}>
              <dt style={{color:'var(--text-muted)',fontSize:13}}>{label}</dt><dd style={{margin:0,fontSize:24,fontWeight:700}}>{value}</dd>
            </div>)}
        </dl>}
        {result.team && <p>You solved {result.individualSolved} individually. Rank, problems solved, points and penalty are for your team.</p>}
        <div className={css.actions}>
          {process.env.NEXT_PUBLIC_CONTEST_RANKLIST_ENABLED==='true' && <a href={link+'/ranklist'}>Public ranklist</a>}
          <a href="/profile">View rating history</a>
          <FeedbackModal kind="CONTEST" refId={id} open={true}/>
        </div>
      </section>
      {!!result.replay?.length && <Replay key={id} attempts={result.replay} earlier={result.earlierAttempts}/>}
      <section className={css.panel} style={{marginTop:20}}>
        <h2>After the contest</h2>
        {result.fromRoom && <p>Showing the official final standings from your contest room. <button onClick={()=>setReload(n=>n+1)}>Retry detailed results</button></p>}
        {result.missed.length>0 && <p>{result.missed.length} unsolved Codeforces {result.missed.length===1?'problem':'problems'} · {result.missed.join(', ')}</p>}
        <div className={css.actions}>
          {result.missed.length>0 && <a href={'/training?set='+result.missed.slice(0,26).join(',')}>Practice missed problems →</a>}
          <a href="/training">Open daily practice</a>
          <a href="/brahmastras">Train with Brahmastras</a>
        </div>
        {result.missed.length>0 && <p>Practice links support rated problems in the public Codeforces catalog.</p>}
      </section>
    </>}
  </main>;
}
