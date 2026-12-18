import AppearanceSettings from '../components/AppearanceSettings';
import {useEffect,useState} from 'react';
import {useSession} from 'next-auth/react';
import {useRouter} from 'next/router';
import {fetchApi} from '../lib/api';
import css from '../components/Training.module.css';
import styles from '../components/Learning.module.css';
import Skyline from '../components/Skyline';

type Summary={id:string;name:string;campus:string;manager:boolean;_count:{members:number}};
type Club=Summary & {invite?:string;members:{user:{username:string;communityRating:number}}[];
  challenges:{id:string;title:string;problems:string[];endsAt:string}[]};
const api='/api/v2/learning/clubs';
export default function Clubs(){
  const {data,status}=useSession();
  const router=useRouter();
  const set=typeof router.query.set==='string'?router.query.set:'';
  return <main className={css.wrap}>
    <nav><a href="/">DivineCode</a><a href="/training">Practice</a><a href="/contests">Contests</a><AppearanceSettings inline/></nav>
    <header className={css.banner}><div><small>Campus & friends</small><h1>Coding clubs</h1>
      <p>Set a weekly challenge for your study group and follow each other’s community ratings.</p></div>
      <Skyline hour={14}/></header>
    {status==='loading'?<p role="status">Opening your clubs…</p>:!data?<a href="/signin">Sign in to create or join a club</a>:
      <Workspace key={data.user?.email} set={set}/>}
  </main>;
}
function Workspace({set}:{set:string}){
  const [clubs,setClubs]=useState<Summary[]>([]);
  const [active,setActive]=useState<Club>();
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(true);
  const [problems,setProblems]=useState(set);
  useEffect(()=>{setProblems(set);},[set]);
  async function load(id?:string,signal?:AbortSignal){
    const data=await fetchApi(api,{signal,cache:'no-store'});
    const selected=id||data.clubs[0]?.id;
    const club=selected?await fetchApi(api+'/'+selected,{signal,cache:'no-store'}):undefined;
    if(signal?.aborted)return;
    setClubs(data.clubs);setActive(club);
  }
  useEffect(()=>{
    const controller=new AbortController();
    load(undefined,controller.signal).catch(()=>{if(!controller.signal.aborted)setMessage('Could not open clubs. Try refreshing.');})
      .finally(()=>{if(!controller.signal.aborted)setBusy(false);});
    return ()=>controller.abort();
  },[]);
  async function run(path?:string,body?:object,id?:string){
    if(busy)return;
    setBusy(true);setMessage('');
    try{
      const r=path===undefined?null:await fetchApi(api+path,{method:'POST',body:JSON.stringify(body||{})});
      await load(id||r?.id);
      if(path!==undefined)setMessage(path.endsWith('/rotate')?'Previous invite disabled.':'Changes saved.');
    }catch(e:any){setMessage(e.status?e.message:'Unable to update your club. Try refreshing.');}
    finally{setBusy(false);}
  }
  return <>
    <div className={css.actions}>
      {clubs.map(c=><button key={c.id} disabled={busy} aria-pressed={c.id===active?.id} onClick={()=>run(undefined,undefined,c.id)}>{c.name} · {c._count.members}</button>)}
      <button disabled={busy} onClick={()=>run(undefined,undefined,active?.id)}>Refresh</button>
    </div>
    <p role="status">{busy?'Loading club…':message}</p>
    {active && <div className={css.grid} key={active.id}>
      <section className={css.panel}>
        <small>{active.campus} · {active._count.members} members</small><h2>{active.name}</h2>
        {active.manager ? <>
          <details className={styles.sync}><summary>Invite members</summary>
            <p>Anyone with the code can join. Share it privately.</p>
            <label>Invite code<input readOnly value={active.invite} onFocus={e=>e.target.select()}/></label>
            <button disabled={busy} onClick={()=>run('/'+active.id+'/rotate',{},active.id)}>Replace invite code</button>
          </details>
          <form onSubmit={e=>{
            e.preventDefault();const form=new FormData(e.currentTarget);
            void run('/'+active.id+'/challenges',{title:form.get('title'),days:Number(form.get('days')),
              problems:problems.trim().toUpperCase().split(/[,\s]+/)},active.id);
          }}>
            <h3>Set a practice challenge</h3>
            <label>Challenge title<input name="title" required minLength={2} maxLength={95} placeholder="Graph week"/></label>
            <label>Codeforces problem IDs<input required value={problems} onChange={e=>setProblems(e.target.value)} placeholder="2000A, 2001B"/></label>
            <p>Use up to 26 distinct IDs or pick a set in <a href="/training">Daily practice</a>. Members can open the set on Codeforces.</p>
            <div className={css.actions}><label>Days to finish<input type="number" min={1} max={30} defaultValue="7" name="days" required/></label>
              <button disabled={busy} type="submit">Post challenge</button></div>
          </form>
        </>:<button disabled={busy} onClick={()=>run('/'+active.id+'/leave')}>Leave club</button>}
        <h3>Latest challenges</h3>
        {!active.challenges.length && <p>Your organizer hasn’t posted a challenge yet.</p>}
        {active.challenges.map(c=><article key={c.id} className={css.row}>
          <strong>{c.title}</strong><p>{c.problems.length} problems · {Date.parse(c.endsAt)<Date.now()?'Ended':'Due'} {new Date(c.endsAt).toLocaleDateString()}</p>
          <div className={css.actions}><a href={'/training?set='+c.problems.join(',')}>Open practice set</a>
          {active.manager && <a href={'/contests/create?set='+c.problems.join(',')}>Draft separate contest</a>}</div></article>)}
        <p>Challenges are private practice lists. Separate contests use normal contest visibility and rules.</p>
      </section>
      <section className={css.panel}><h2>Club standings</h2><p>Top 50 by community Elo</p>
        {active.members.map(({user},i)=><p key={user.username} className={css.row}>
          <a href={'/u/'+encodeURIComponent(user.username)}>{i+1}. {user.username}</a> · {user.communityRating}</p>)}
      </section>
    </div>}
    <div className={styles.coach} style={{marginTop:20}}>
      <section><h3>Create a club</h3><form onSubmit={e=>{
        e.preventDefault();const f=new FormData(e.currentTarget);void run('',{name:f.get('name'),campus:f.get('campus')});
      }}>
        <label>Club name<input name="name" required minLength={2} maxLength={70}/></label>
        <label>College or community<input name="campus" required minLength={2} maxLength={100}/></label>
        <button disabled={busy}>Create private club</button>
      </form></section>
      <section><h3>Join with an invite</h3><form onSubmit={e=>{
        e.preventDefault();void run('/join',{invite:new FormData(e.currentTarget).get('invite')});
      }}>
        <label>Private code<input name="invite" required maxLength={32}/></label>
        <p>Members will see your username and community Elo.</p>
        <button disabled={busy}>Join club</button>
      </form></section>
    </div>
  </>;
}
