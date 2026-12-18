import {useEffect,useState} from 'react';
import {fetchApi} from '../lib/api';
import css from './Learning.module.css';

// Saving and restoring are explicit because a learner may have different drafts on two devices.
export default function AccountCopy<T>({kind,value,restore}:{kind:'notebook'|'project';value:T|null;restore:(v:T)=>void}){
  const [record,setRecord]=useState<{version:number;data:T|null;updatedAt?:string}>();
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [confirm,setConfirm]=useState<'save'|'restore'>();
  const [read,setRead]=useState(0);
  const path='/api/v2/learning/records/'+kind;
  useEffect(()=>{
    const controller=new AbortController();
    setBusy(true);
    fetchApi(path,{cache:'no-store',signal:controller.signal}).then(r=>{
      if(!controller.signal.aborted){setRecord(r);setMessage('');}
    }).catch(()=>{if(!controller.signal.aborted)setMessage('Account copy unavailable. Your local progress is still here.');})
      .finally(()=>{if(!controller.signal.aborted)setBusy(false);});
    return ()=>controller.abort();
  },[path,read]);
  async function save(){
    if(!record||!value)return;
    setBusy(true);
    try{
      const result=await fetchApi(path,{method:'PUT',body:JSON.stringify({version:record.version,data:value})});
      setRecord({version:result.version,data:value,updatedAt:new Date().toISOString()});
      setMessage('Saved to your account.');
    }catch(e:any){
      setMessage(e.status?e.message:'Could not upload this copy.');
      if(e.status===409)setRecord(undefined);
    }finally{setBusy(false);setConfirm(undefined);}
  }
  return <details className={css.sync}>
    <summary>Continue on another device</summary>
    <p>{record?.updatedAt?'Account copy saved '+new Date(record.updatedAt).toLocaleString()+'. ':' '}Save a copy here, then load it on another device. Changes stay on this device until you save again.</p>
    {confirm && <p>{confirm==='save'?'Replace your previous account copy?':'Replace the current local copy with the account copy?'}</p>}
    <div className={css.buttons}>
      {!record?<button disabled={busy} onClick={()=>setRead(r=>r+1)}>{busy?'Checking…':'Refresh'}</button>:confirm?
        <><button disabled={busy} onClick={()=>{
          if(confirm==='save')void save();
          else if(record.data){restore(record.data);setConfirm(undefined);setMessage('Loaded your account copy.');}
        }}>Confirm {confirm==='save'?'save':'restore'}</button><button disabled={busy} onClick={()=>setConfirm(undefined)}>Cancel</button></>:
        <><button disabled={!value||busy} onClick={()=>record.version?setConfirm('save'):void save()}>Save to account</button>
          <button disabled={!record.data||busy} onClick={()=>setConfirm('restore')}>Load account copy</button>
          <button disabled={busy} onClick={()=>setRead(n=>n+1)}>Refresh</button></>}
    </div>
    <small role="status">{message}</small>
  </details>;
}
