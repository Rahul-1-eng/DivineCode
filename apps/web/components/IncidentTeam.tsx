import {useEffect,useRef,useState} from 'react';
import {useSession} from 'next-auth/react';
import {fetchApi} from '../lib/api';
import {Run,scene} from '../lib/incident';
import css from './Incident.module.css';

export type Team={code:string;scenario:number;run:Run;version:number;players:number;seat:number;vote:number|null;counts:number[];cast:number;resolveIn:number};

export function useTeam(){
  const [room,set]=useState<Team>();
  const [error,report]=useState('');
  const [busy,wait]=useState(false);
  const generation=useRef(0);
  const {data,status}=useSession();
  const member=status==='authenticated'&&!data?.user?.email?.endsWith('@guest.invalid');
  useEffect(()=>{
    generation.current++;set(undefined);wait(false);report('');
  },[data?.user?.email]);

  async function send(action:string,extra:Record<string,unknown>={}){
    const g=generation.current;
    const read=action==='read';
    if(!read){wait(true);report('');}
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),12000);
    try{
      const result=await fetchApi('/api/v2/incidents',{method:'POST',cache:'no-store',signal:controller.signal,
        body:JSON.stringify({action,code:room?.code,...extra})});
      if(g!==generation.current)return;
      if(action==='leave'){
        generation.current++;set(undefined);wait(false);report('');
      }else{
        set(prev=>prev&&result.version<prev.version?prev:result);
        if(read)report(prev=>prev.startsWith('Reconnecting')?'':prev);
      }
    }catch(e:any){
      if(g!==generation.current)return;
      if(action==='leave'||(read&&[401,403,404].includes(e.status))){
        generation.current++;set(undefined);wait(false);
      }
      report(read&&![401,403,404].includes(e.status)?'Reconnecting to the team…':
        e.name==='AbortError'?'Connection timed out. Check your room before retrying.':e.message);
    }finally{clearTimeout(timer);if(!read&&g===generation.current)wait(false);}
  }

  useEffect(()=>{
    if(!room||!scene(room.scenario,room.run.node))return;
    let reading=false;
    const poll=async()=>{
      if(document.hidden||reading)return;
      reading=true;
      try{await send('read');}finally{reading=false;}
    };
    const interval=setInterval(poll,3000);
    document.addEventListener('visibilitychange',poll);
    return ()=>{clearInterval(interval);document.removeEventListener('visibilitychange',poll);};
  },[room?.code,room?.run.node]);

  return {room,busy,error,member,status,send};
}

export function TeamPanel({team,id}:{team:ReturnType<typeof useTeam>;id:number}){
  const {room,busy,error,member,status,send}=team;
  const [offer,change]=useState(false);
  const [code,input]=useState('');
  const [copy,indicate]=useState('Copy invite code');
  useEffect(()=>{indicate('Copy invite code');},[room?.code]);
  const canSettle=room?.seat===1 && room.cast>=2 && (room.cast===room.players||room.resolveIn===0);
  return <div className={css.team}>
    {!room?<div className={css.row}>
      <strong>Solo drill</strong>
      <button className={css.link} aria-expanded={offer} onClick={()=>change(!offer)}>{offer?'Close team setup':'Play with a team →'}</button>
    </div>:<div className={css.row}>
      <strong>Team drill · {room.players}/8 joined · {room.seat===1?'You lead':'Your seat '+room.seat}</strong>
      <button className={css.link} disabled={busy} onClick={()=>send('leave')}>Leave team</button>
    </div>}
    {!room && offer && <>
      <p>Invite up to seven people to a fresh case. Your solo attempt stays here. Share the private code with teammates you trust. Rooms close after two hours.</p>
      {member?<div className={css.form}>
        <button className={css.primary} disabled={busy} onClick={()=>send('create',{scenario:id})}>Create team drill</button>
        <input aria-label="Private invite code" placeholder="Paste an invite code" value={code} maxLength={40} onChange={e=>input(e.target.value.trim())}/>
        <button className={css.link} disabled={busy||!code} onClick={()=>send('join',{code})}>Join team</button>
      </div>:status==='loading'?'Checking sign-in…':<a href="/signin?next=incident">Sign in with a member account to play together →</a>}
    </>}
    {room&&<>
      <div className={css.form}>
        <input aria-label="Team code" value={room.code} readOnly onFocus={e=>e.target.select()}/>
        <button className={css.link} onClick={async()=>{
          try{await navigator.clipboard.writeText(room.code);indicate('Code copied');}
          catch{indicate('Select and copy the code manually');}
        }}>{copy}</button>
      </div>
      {!!room.counts.length&&<>
        <p aria-live="polite">{room.cast} of {room.players} voted. {room.players<2?'Invite a second player to proceed.':'A majority of at least two advances the case. Change your vote until it passes.'}</p>
        {room.cast>=2&&<p>For a split vote, the lead chooses among the top responses once everyone votes or 45 seconds pass.</p>}
        {canSettle&&room.counts.map((n,i)=>n===Math.max(...room.counts)&&
          <button className={css.primary} key={i} disabled={busy} onClick={()=>send('resolve',{turn:room.run.history.length,choice:i})}>Choose {'ABC'[i]} for team</button>)}
      </>}
    </>}
    {error&&<p role="alert">{error} <a href="/status">Check connection</a></p>}
  </div>;
}

const clues=[
  ['Payroll desk','We didn’t ask staff to confirm their passwords today. Use our staff directory to call back.'],
  ['Dispatch','One workstation still prints. Drivers have paper manifests for the next hour.'],
  ['School office','A parent opened the list without signing in. We can take registrations by phone while the link is closed.'],
  ['Travel desk','No laptop has been handed in. The device inventory can tell IT which computer to lock.'],
  ['Accounts','The phone number in this email differs from the one on our existing supplier contract.'],
  ['Box office','A slow payment screen can still mean a successful charge. We can check the transaction records.']
];
const fieldNotes:Record<string,string>={
  verify:'The forwarding rule stays in place after a password change. Find out which messages were affected.',
  mail:'People on the compromised mailbox may miss email warnings. Another contact method is available.',
  outage:'Support can work with a smaller set of verified accounts.',
  spare:'A separate copy can still be damaged. Check a sample in a clean environment.',
  backup:'Compare yesterday’s copy with the orders received this morning.',
  spread:'Contact the privacy lead. Forwarding the screenshot would create another copy.',
  records:'The access log can help distinguish confirmed views from possible exposure.',
  scope:'A family should only see its own details. Test with separate accounts.',
  alert:'No one from IT requested an approval. Decline and report anything unexpected.',
  files:'A pending lock is different from a confirmed lock. Keep checking for a receipt.',
  voice:'A familiar voice alone cannot authorise a change in bank details.',
  bank:'Use the official number on the company bank statement to reach the fraud desk.',
  check:'Review other pending payments for the same change before releasing them.',
  rumour:'Support has confirmed an outage. The cause is still unknown.',
  payments:'Match each order with its receipt before asking anyone to pay again.',
  brief:'People need one confirmed fact, one useful next step and a time to expect another update.',
  review:'The next shift needs to know what was checked, what remains and who owns each task.'
};

export function FieldNote({id,node}:{id:number;node:string}){
  const [reveal,show]=useState(false);
  useEffect(()=>{const t=setTimeout(()=>show(true),8000);return ()=>clearTimeout(t);},[]);
  const [from,text]=node==='start'?clues[id]:['Response desk',fieldNotes[node]];
  if(!text)return null;
  return <div className={css.field} aria-live="polite">
    <small>DISPATCH &nbsp; / &nbsp; {from}</small>
    {reveal?<p>{text}</p>:<button className={css.link} onClick={()=>show(true)}>Read field note now →</button>}
  </div>;
}
