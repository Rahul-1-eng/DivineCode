import {useEffect,useRef,useState} from 'react';
import type {ChangeEvent} from 'react';
import ContestCover from './ContestCover';
import {prepareContestCover} from '../lib/localRaster';
import {fetchApi} from '../lib/api';
import type {CoverInput} from '../lib/contestCover';
import styles from './ContestCoverEditor.module.css';
export type CoverDraft={image:string;consent:boolean};
export const blankCover=():CoverDraft=>({image:'',consent:false});
type Props={contest:CoverInput;member:boolean;value:CoverDraft;onChange:(value:CoverDraft)=>void;onBusyChange?:(busy:boolean)=>void;onSaved?:(metadata:{hasCustomCover:boolean;coverRevision:string|null})=>void};

export default function ContestCoverEditor({contest,member,value,onChange,onBusyChange,onSaved}:Props){
 const [processing,setProcessing]=useState(false),[saving,setSaving]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const seq=useRef(0),request=useRef<AbortController>();
 const canEdit=member&&(!onSaved||contest.canManage===true);
 const busy=processing||saving;
 useEffect(()=>{onBusyChange?.(busy);},[busy,onBusyChange]);
 useEffect(()=>()=>{seq.current++;request.current?.abort();onBusyChange?.(false);},[]);
 async function choose(event:ChangeEvent<HTMLInputElement>){
  const file=event.target.files?.[0];event.target.value='';if(!file||!canEdit||saving)return;
  const current=++seq.current;setError('');setNotice('');setProcessing(true);
  try{const image=await prepareContestCover(file);if(current===seq.current)onChange({image,consent:false});}
  catch(e){if(current===seq.current)setError(e instanceof Error?e.message:'Could not prepare the cover.');}
  finally{if(current===seq.current)setProcessing(false);}
 }
 function clearDraft(){seq.current++;setProcessing(false);setError('');setNotice('');onChange(blankCover());}
 async function save(remove=false){
  if(!canEdit||busy||!onSaved||!contest.id||(!remove&&(!value.image||!value.consent)))return;
  const ctrl=new AbortController();request.current=ctrl;setSaving(true);setError('');setNotice('');
  try{
   const data=await fetchApi('/api/v2/contests/'+encodeURIComponent(contest.id)+'/cover',{method:remove?'DELETE':'PUT',signal:ctrl.signal,...(!remove?{body:JSON.stringify({image:value.image,consent:true})}:{})});
   if(ctrl.signal.aborted)return;
   if(remove?data?.hasCustomCover!==false:(data?.hasCustomCover!==true||typeof data.coverRevision!=='string'))throw Error('Could not confirm the updated artwork.');
   onSaved({hasCustomCover:data.hasCustomCover,coverRevision:typeof data.coverRevision==='string'?data.coverRevision:null});onChange(blankCover());
   setNotice(remove?'Uploaded cover removed. Generated artwork restored.':'Contest artwork updated.');
  }catch(e){if(!ctrl.signal.aborted)setError((e as Error).message||'Artwork could not be changed.');}
  finally{if(!ctrl.signal.aborted)setSaving(false);}
 }
 return <section className={styles.editor} aria-label="Contest cover editor">
  <h3>Contest artwork · optional</h3>
  <ContestCover contest={contest} large preview={value.image}/>
  <p>{value.image?'Local cover preview; not yet published.':contest.hasCustomCover===true?'Current uploaded cover.':'Generated artwork preview; no image upload required.'}</p>
  <p>We resize a selected image to a centered 16:5 static cover (up to 128 KiB) on your device. Keep important content centered, and only upload artwork you own or have permission to publish. Without an image, DivineCode creates a deterministic theme cover from the contest details.</p>
  <label>Optional contest cover image<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={!canEdit||busy} onChange={choose}/></label>
  {!canEdit&&<p>Only a signed-in member who owns the contest can upload custom artwork. The generated cover remains available.</p>}
  {processing&&<p role="status">Preparing artwork locally…</p>}
  {value.image&&<><label className={styles.consent}><input type="checkbox" checked={value.consent} disabled={busy} onChange={e=>onChange({...value,consent:e.target.checked})}/>I have rights to this artwork and consent to publish it to everyone when the contest is publicly visible.</label><div className={styles.actions}>
   {onSaved&&<button type="button" disabled={!value.consent||busy||!canEdit} onClick={()=>void save()}>Save uploaded cover</button>}
   <button type="button" disabled={saving} onClick={clearDraft}>Discard selected cover</button>
  </div></>}
  {onSaved&&contest.hasCustomCover===true&&<div className={styles.actions}><button type="button" disabled={!canEdit||busy} onClick={()=>void save(true)}>Remove uploaded cover</button></div>}
  {error&&<p className={styles.error} role="alert">{error}</p>}
  {notice&&<p role="status">{notice}</p>}
  {saving&&<p role="status">Saving artwork…</p>}
 </section>;
}
