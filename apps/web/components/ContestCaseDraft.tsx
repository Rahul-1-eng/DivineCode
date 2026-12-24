import { useEffect, useRef, useState } from 'react';
import { fetchApi } from '../lib/api';

import {CaseDraft as Draft,readCaseDrafts,editCaseDraft,reviewedCasePayload} from '../lib/contestCaseDraft';
export default function ContestCaseDraft({problemId,contestId,onClose}:{problemId:string;contestId:string;onClose:()=>void}) {
  const [solution,setSolution]=useState('');
  const [consent,setConsent]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [drafts,setDrafts]=useState<Draft[]>([]);
  const [copied,setCopied]=useState(false);
  const [manualCopy,setManualCopy]=useState('');
  const request=useRef<AbortController|null>(null);
  const heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{heading.current?.focus();return()=>{const active=request.current;request.current=null;active?.abort();};},[]);
  async function generate(){
    if(request.current||!consent||!solution.trim())return;
    const controller=new AbortController();request.current=controller;
    const timer=setTimeout(()=>controller.abort(),35000);
    setBusy(true);setConsent(false);setError('');setDrafts([]);setManualCopy('');setCopied(false);
    try{
      const response=await fetchApi('/api/v2/problems/'+encodeURIComponent(problemId)+'/preview-ai-testcases',{method:'POST',body:JSON.stringify({consent:true,masterSolution:solution}),signal:controller.signal});
      if(request.current!==controller)return;
      const cases=readCaseDrafts(response);
      if(!cases.length)throw new Error('No usable drafts returned.');
      setDrafts(cases);
    }catch(e:any){if(request.current===controller)setError(controller.signal.aborted?'Generation timed out. No test cases were saved.':e.message||'Could not generate drafts.');}
    finally{clearTimeout(timer);if(request.current===controller){request.current=null;setBusy(false);}}
  }
  function update(index:number,patch:Partial<Draft>){setDrafts(rows=>rows.map((row,i)=>i===index?editCaseDraft(row,patch):row));setCopied(false);setManualCopy('');}
  const reviewed=reviewedCasePayload(drafts);
  async function copy(){
    const json=JSON.stringify(reviewed,null,2);
    try{await navigator.clipboard.writeText(json);setCopied(true);}catch{setManualCopy(json);}
  }
  return <section aria-labelledby="case-draft-heading" style={{padding:16,border:'1px solid var(--border-color)',borderRadius:12,marginTop:12,width:'100%',background:'var(--bg-card)'}}>
    <div style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'center'}}><h3 ref={heading} tabIndex={-1} id="case-draft-heading">AI test-case draft workshop</h3><button type="button" onClick={onClose}>Close draft workshop</button></div>
    <p>Generate suggestions before the contest starts. AI outputs can be wrong. Nothing here modifies the problem or hidden judge tests.</p>
    <label style={{display:'grid',gap:6}}>Your reference solution<textarea rows={6} value={solution} maxLength={16000} onChange={e=>{setSolution(e.target.value);setConsent(false);setDrafts([]);setCopied(false);setManualCopy('');setError('');}} disabled={busy} style={{width:'100%',background:'var(--bg-main)',color:'var(--text-main)'}}/></label>
    <label style={{display:'flex',gap:8,margin:'10px 0'}}><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} disabled={busy}/>I consent to sending my reference solution and owned problem statement to the configured AI provider.</label>
    <button type="button" disabled={busy||!consent||!solution.trim()} onClick={generate}>{busy?'Generating drafts…':'Generate candidate drafts'}</button>
    {error&&<p role="alert">{error}</p>}
    {drafts.length>0&&<p role="status">{drafts.length} candidates. Verify every input and expected output against a trusted solution.</p>}
    {drafts.map((row,index)=><fieldset key={index} style={{marginTop:12,border:'1px solid var(--border-color)',minWidth:0}}><legend>Candidate {index+1}</legend>
      <label style={{display:'grid'}}>Input<textarea rows={3} value={row.input} maxLength={4096} onChange={e=>update(index,{input:e.target.value,reviewed:false})}/></label>
      <label style={{display:'grid'}}>Expected output<textarea rows={3} value={row.expectedOutput} maxLength={4096} onChange={e=>update(index,{expectedOutput:e.target.value,reviewed:false})}/></label>
      {row.explanation&&<p>{row.explanation}</p>}
      <label><input type="checkbox" checked={row.reviewed} disabled={!row.expectedOutput.trim()} onChange={e=>update(index,{reviewed:e.target.checked})}/> I verified this case against a trusted reference solution.</label>
    </fieldset>)}
    {drafts.length>0&&<><button type="button" disabled={!reviewed.length} onClick={copy}>Copy reviewed candidates ({reviewed.length})</button>{copied&&<p role="status">Copied reviewed draft cases.</p>}{manualCopy&&<label>Copy manually<textarea readOnly rows={5} value={manualCopy} style={{width:'100%'}}/></label>}</>}
    <p>Use the <a href={'/contests/'+encodeURIComponent(contestId)+'/edit'}>manual problem-authoring editor</a> to create a new reviewed custom problem or prepare a replacement. These drafts never append to the existing judge automatically.</p>
  </section>;
}
