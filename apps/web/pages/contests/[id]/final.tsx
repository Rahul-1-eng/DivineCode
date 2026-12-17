import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { useSession } from 'next-auth/react';
import { fetchApi } from '../../../lib/api';
import FeedbackModal from '../../../components/FeedbackModal';
import css from '../../../components/Training.module.css';

type Result = {
  contestName:string; date:string; team:boolean; rank:number|null; solved:number; individualSolved:number;
  score:number; penalty:number; coins:number|null; ratingBefore:number|null; ratingAfter:number|null;
  ratingStatus:'rated'|'organizer'|'unofficial'|'unrated'|'missing';
  missed:string[];
};

function signed(n:number) { return n>0 ? '+'+n : String(n); }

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
    fetchApi('/api/v2/training/results/'+encodeURIComponent(id),{signal:abort.signal, cache:'no-store'})
      .then(data=>{if (!abort.signal.aborted) setResult(data);})
      .catch(e=>{if (!abort.signal.aborted) setError(e.status ? e.message : 'Unable to reach the results service.');});
    return ()=>abort.abort();
  },[id,status,session?.user?.email,reload,router]);
  const before=result?.ratingBefore, after=result?.ratingAfter;
  return <main className={css.wrap} style={{maxWidth:910}}>
    <nav><a href="/">DivineCode</a><a href={link}>Back to contest</a><a href="/profile">My profile</a></nav>
    {error ? <section className={css.panel}><h1>Results unavailable</h1><p role="alert">{error}</p>
      <button onClick={()=>setReload(n=>n+1)}>Retry</button></section> : !result ? <p role="status">Loading contest results…</p> :
    <>
      <FeedbackModal kind="CONTEST" refId={id} open={true}/>
      <section className={css.panel}>
        <small>Final standings · {new Date(result.date).toLocaleDateString()}</small>
        <h1>{result.contestName}</h1>
        {before!=null && after!=null ? <>
          <p>Global rating</p>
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
        </div>
      </section>
      <section className={css.panel} style={{marginTop:20}}>
        <h2>After the contest</h2>
        {result.missed.length>0 && <p>{result.missed.length} unsolved Codeforces {result.missed.length===1?'problem':'problems'} · {result.missed.join(', ')}</p>}
        <div className={css.actions}>
          {result.missed.length>0 && <a href={'/training?set='+result.missed.slice(0,26).join(',')}>Practice missed problems →</a>}
          <a href="/training">Open daily practice</a>
        </div>
        {result.missed.length>0 && <p>Practice links support rated problems in the public Codeforces catalog.</p>}
      </section>
    </>}
  </main>;
}
