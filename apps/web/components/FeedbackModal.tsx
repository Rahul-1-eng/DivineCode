/**
 * @file FeedbackModal.tsx
 * @author Rahul
 * @description Star-rating feedback dialog shown after an experience ends
 * (AI interview, live recruiter call, contest). Skipping is always allowed;
 * contest results and interview reports wait for the reader to opt in.
 */

import { useEffect, useState, useRef } from 'react';
import { useSession } from 'next-auth/react';
import s from './Feedback.module.css';
import { fetchApi } from '../lib/api';

export type FeedbackKind = 'AI_INTERVIEW' | 'HUMAN_INTERVIEW' | 'CONTEST' | 'PLATFORM';

const KIND_COPY: Record<FeedbackKind, { title: string; question: string }> = {
  AI_INTERVIEW: { title: 'How was your AI interview?', question: 'Rate the interviewer, question quality and overall experience.' },
  HUMAN_INTERVIEW: { title: 'How was your live interview?', question: 'Rate the recruiter, the call quality and how useful the session was.' },
  CONTEST: { title: 'How was this contest?', question: 'Rate the problems, judging speed and overall arena experience.' },
  PLATFORM: { title: 'How is DivineCode doing?', question: 'Rate your overall experience on the platform.' }
};

interface FeedbackModalProps {
  kind: FeedbackKind;
  refId: string;
  /** Offer feedback after this experience ends. Only a departing caller opens the form automatically. */
  open: boolean;
  onClose?: () => void;
}

export default function FeedbackModal(props:FeedbackModalProps){
  const {data}=useSession();
  if(!props.open||!props.refId)return null;
  return <Feedback key={[props.kind,props.refId,data?.user?.email].join(':')} {...props}/>;
}

function Feedback({kind,refId,onClose}:FeedbackModalProps){
  const live=kind==='HUMAN_INTERVIEW';
  const [visible,show]=useState(live);
  const [stars,rate]=useState(0);
  const [comments,edit]=useState('');
  const [state,set]=useState<'idle'|'loading'|'error'|'ready'|'saving'|'retry'|'sent'>('idle');
  const [attempt,retry]=useState(0);
  const dialog=useRef<HTMLDialogElement>(null);
  const close=useRef(onClose);
  const pending=useRef<AbortController>();
  const saved=useRef(false);
  const title=KIND_COPY[kind];
  useEffect(()=>{close.current=onClose;},[onClose]);
  useEffect(()=>{
    if(!visible)return;
    const box=dialog.current!;
    box.showModal();
    return ()=>{box.close();pending.current?.abort();};
  },[visible]);
  useEffect(()=>{
    if(!visible||saved.current)return;
    let active=true;
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),12000);
    set('loading');
    fetchApi('/api/v2/feedback/mine?kind='+kind+'&refId='+encodeURIComponent(refId),
      {signal:controller.signal,cache:'no-store'}).then(data=>{
      if(!active)return;
      if(!data?.success)throw Error();
      if(data.submitted){show(false);set('sent');close.current?.();return;}
      saved.current=true;set('ready');
    }).catch(()=>{if(active)set('error');}).finally(()=>clearTimeout(timeout));
    return ()=>{active=false;clearTimeout(timeout);controller.abort();};
  },[kind,refId,visible,attempt]);
  function dismiss(){
    pending.current?.abort();
    saved.current=false;
    set('idle');show(false);close.current?.();
  }
  async function submit(){
    if(!stars||pending.current)return;
    const controller=new AbortController();
    pending.current=controller;
    const timeout=setTimeout(()=>controller.abort(),15000);
    set('saving');
    try{
      const reply=await fetchApi('/api/v2/feedback',{method:'POST',signal:controller.signal,body:JSON.stringify({kind,refId,rating:stars,comments})});
      if(!reply?.success)throw Error();
      if(!controller.signal.aborted){set('sent');show(false);close.current?.();}
    }catch{set('retry');}
    finally{clearTimeout(timeout);pending.current=undefined;}
  }
  return <>
    {!live&&(state==='sent'?<span role="status">Feedback received. Thank you!</span>:
      <button className={s.trigger} onClick={()=>show(true)}>Rate this {kind==='CONTEST'?'contest':'interview'}</button>)}
    <dialog ref={dialog} className={s.box} aria-labelledby="feedback-title"
      onCancel={e=>{e.preventDefault();dismiss();}} onClick={e=>{if(e.target===dialog.current)dismiss();}}>
      <div>
        <h2 id="feedback-title">{title.title}</h2>
        {state==='error'?<><p role="alert">Could not check for previous feedback.</p><button onClick={()=>retry(n=>n+1)}>Check again</button></>:
          state==='idle'||state==='loading'?<p role="status">Checking previous feedback…</p>:<>
            <p>{title.question}</p>
            <div role="group" aria-label="Your rating" className={s.stars}>
              {[1,2,3,4,5].map(n=><button key={n} aria-label={n+' star'+(n===1?'':'s')} aria-pressed={stars===n}
                disabled={state==='saving'} onClick={()=>rate(n)} data-on={n<=stars}>{n<=stars?'★':'☆'}</button>)}
            </div>
            <label>Comments (optional)
              <textarea value={comments} rows={4} maxLength={2000} onChange={event=>edit(event.target.value)} disabled={state==='saving'}/>
            </label>
            {state==='retry'&&<p role="alert">Could not confirm delivery. Your comments are still here.</p>}
          </>}
        <div className={s.actions}>
          <button onClick={dismiss}>{live?'Back to bookings':'Close'}</button>
          {['ready','saving','retry'].includes(state)&&<button className={s.submit} disabled={!stars||state==='saving'} onClick={submit}>
            {state==='saving'?'Sending…':state==='retry'?'Retry feedback':'Send feedback'}</button>}
        </div>
      </div>
    </dialog>
  </>;
}
