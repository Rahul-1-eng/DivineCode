import {useEffect,useRef,useState} from 'react';
import {fetchApiWithRetry} from '../lib/api';
import {applyStatus,confirmedReceipt,readReceipt,receiptKey,submissionBlocked,type Receipt} from '../lib/submissionRecovery';
import css from './SubmissionRecovery.module.css';

type Attempt={key:string;startedAt:number;receipt:Receipt};
export function useSubmissionRecovery(account:unknown,contestId:unknown,problemId:unknown){
 const key=receiptKey(account,contestId,problemId);
 const active=useRef(key);active.current=key;
 const record=useRef<{key:string;receipt:Receipt|null}>({key:'',receipt:null});
 const lock=useRef<Attempt|null>(null);
 const [view,setView]=useState<{key:string;receipt:Receipt|null;stored:boolean}>({key:'',receipt:null,stored:true});
 const [checking,setChecking]=useState('');
 const [message,setMessage]=useState<{key:string;text:string}>({key:'',text:''});
 function load(k:string){try{return {key:k,receipt:readReceipt(JSON.parse(localStorage.getItem(k)||'null')),stored:true};}catch{return {key:k,receipt:null,stored:false};}}
 useEffect(()=>{
  if(!key){record.current={key:'',receipt:null};setView({key:'',receipt:null,stored:true});return;}
  function sync(){if(active.current!==key)return;const v=load(key);record.current=v;setView(v);}
  sync();
  const storage=(e:StorageEvent)=>{if(e.key===key&&(!lock.current||lock.current.key!==key))sync();};
  window.addEventListener('storage',storage);
  return()=>window.removeEventListener('storage',storage);
 },[key]);
 function save(k:string,next:Receipt|null){
  let stored=true;
  try{if(next)localStorage.setItem(k,JSON.stringify(next));else localStorage.removeItem(k);}catch{stored=false;}
  if(active.current===k){record.current={key:k,receipt:next};setView({key:k,receipt:next,stored});}
 }
 const visible=view.key===key?view.receipt:null;
 function begin():Attempt|null{
  if(!key||record.current.key!==key||lock.current||submissionBlocked(record.current.receipt))return null;
  // Re-read for another tab's outstanding attempt. This is a local safeguard,
  // not an atomic cross-tab or server idempotency guarantee.
  if(view.stored){const latest=load(key);if(submissionBlocked(latest.receipt)){record.current=latest;setView(latest);return null;}}
  const startedAt=Date.now(),receipt:Receipt={state:'unconfirmed',startedAt};
  const attempt={key,startedAt,receipt};lock.current=attempt;save(key,receipt);setMessage({key,text:''});return attempt;
 }
 function confirmed(attempt:Attempt,value:unknown){
  const next=confirmedReceipt(value,attempt.startedAt);if(!next)return false;
  attempt.receipt=next;save(attempt.key,next);return true;
 }
 function result(attempt:Attempt,value:unknown){
  const next=applyStatus(attempt.receipt,value);if(next){attempt.receipt=next;save(attempt.key,next);}return next;
 }
 function end(attempt:Attempt){if(lock.current===attempt)lock.current=null;}
 async function check(){
  if(!key||checking||!visible?.submissionId||lock.current)return;
  const snapshot=visible,k=key;setChecking(k);setMessage({key:k,text:''});
  try{
   const response=await fetchApiWithRetry(`/api/v2/submissions/${encodeURIComponent(snapshot.submissionId!)}/receipt`,{method:'GET',cache:'no-store'},{maxAttempts:2,timeoutMs:8000});
   if(active.current!==k||record.current.receipt?.submissionId!==snapshot.submissionId)return;
   const next=applyStatus(snapshot,response?.submission,String(contestId),String(problemId));
   if(!next)throw new Error('Unexpected receipt response.');
   save(k,next);setMessage({key:k,text:next.state==='terminal'?'Final verdict received.':`Server confirms ${next.status?.toLowerCase()||'pending'}. Check again later.`});
  }catch{if(active.current===k)setMessage({key:k,text:'Status could not be verified. Your submission reference is retained. No new submission was sent.'});}
  finally{setChecking(current=>current===k?'':current);}
 }
 return {key,ready:!!key&&view.key===key,receipt:visible,blocked:!key||view.key!==key||submissionBlocked(visible),stored:view.key!==key||view.stored,
  begin,confirmed,result,end,isCurrent:(attempt:Attempt)=>active.current===attempt.key,check,checking:checking===key&&!!key,message:message.key===key?message.text:'',allowNew:()=>{if(key&&!lock.current){save(key,null);setMessage({key,text:''});}}};
}
export type Recovery=ReturnType<typeof useSubmissionRecovery>;
export default function SubmissionRecovery({recovery,contestId,busy=false}:{recovery:Recovery;contestId:unknown;busy?:boolean}){
 const [confirm,setConfirm]=useState(false);const r=recovery.receipt;
 useEffect(()=>setConfirm(false),[recovery.key,r?.startedAt]);
 if(!r)return null;
 return <section className={css.panel} aria-label="Submission recovery"><div className={css.top}><strong>Submission receipt</strong><span data-state={r.state}>{r.state==='unconfirmed'?'NOT CONFIRMED':r.state==='terminal'?'FINAL VERDICT':'SERVER RECEIVED'}</span></div>
  <p>{r.state==='unconfirmed'?'We cannot confirm whether the server received your submission. Check the contest submission history before trying again.':r.state==='terminal'?`${r.verdict?.replaceAll('_',' ')} · ${r.status}`:`Reference ${r.submissionId}. ${r.status||'Awaiting judge result'}. Refreshing this status will not send your code again.`}</p>
  {r.state==='terminal'&&<small>Reference {r.submissionId}</small>}
  {!recovery.stored&&<p>Browser storage is unavailable; this receipt will not survive a reload.</p>}
  {recovery.message&&<p role="status">{recovery.message}</p>}
  <div className={css.actions}>{r.submissionId&&r.state!=='terminal'&&<button disabled={busy||recovery.checking} onClick={recovery.check}>{recovery.checking?'Checking…':'Check submission status'}</button>}
   {typeof contestId==='string'&&<a href={'/contests/'+encodeURIComponent(contestId)}>Open contest submissions ↗</a>}
   {r.state!=='terminal'&&(confirm?<><button disabled={busy||recovery.checking} onClick={()=>{recovery.allowNew();setConfirm(false);}}>Confirm new attempt</button><button onClick={()=>setConfirm(false)}>Cancel</button></>:<button disabled={busy||recovery.checking} onClick={()=>setConfirm(true)}>Allow a new attempt</button>)}
  </div>{confirm&&<p>Only continue if you checked the contest history. The previous attempt could still be judged; starting another may count as a separate submission.</p>}
 </section>;
}
