import {useEffect,useRef,useState} from 'react';
import type {ChangeEvent} from 'react';
import {fetchApi} from '../lib/api';
import {applyExtraction,authoredImageSource,blankCase,blankSections,formatStatement,plainStatement,readExtractedQuestion,validQuestionCases,MAX_QUESTION_IMAGE_BYTES} from '../lib/questionBuilder';
import type {QuestionDraft,ExtractedQuestion} from '../lib/questionBuilder';
import AuthoredProblemIllustration from './AuthoredProblemIllustration';
import css from './QuestionBuilder.module.css';

async function prepareImage(file:File):Promise<string>{
 if(!['image/jpeg','image/png','image/webp','image/gif'].includes(file.type)||!file.size||file.size>2*1024*1024)throw Error('Choose a PNG, JPEG, WebP or GIF up to 2 MB.');
 const url=URL.createObjectURL(file);
 try{
  const image=new Image();
  await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(Error('Could not open this image.'));image.src=url;});
  const w=image.naturalWidth,h=image.naturalHeight;
  if(!w||!h||w*h>20000000)throw Error('Image dimensions are too large.');
  // Re-encode locally as a static raster. This drops metadata, preserves no
  // active content and bounds memory/storage. No network request here.
  const canvas=document.createElement('canvas'),scale=Math.min(1,1800/Math.max(w,h));
  canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('Image preview is unavailable.');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
  for(const candidate of [canvas.toDataURL('image/png'),...([.94,.85,.72] as const).map(q=>canvas.toDataURL('image/jpeg',q))]){
   if(candidate.length<=Math.ceil(MAX_QUESTION_IMAGE_BYTES/3)*4+23&&authoredImageSource(candidate))return candidate;
  }
  throw Error('This image is still too large after local compression. Crop or simplify it to preserve readability.');
 }finally{URL.revokeObjectURL(url);}
}
type Props={value:QuestionDraft;onChange:(value:QuestionDraft)=>void;member:boolean;onBusyChange?:(busy:boolean)=>void};
export default function QuestionBuilder({value,onChange,member,onBusyChange}:Props){
 const [sections,setSections]=useState(blankSections);
 const [reading,setReading]=useState(false),[extracting,setExtracting]=useState(false),[error,setError]=useState('');
 const [consent,setConsent]=useState(false),[draft,setDraft]=useState<ExtractedQuestion>();
 const [showPreview,setShowPreview]=useState(false);
 const [setterNotes,setSetterNotes]=useState('');
 const revision=useRef(0),request=useRef<AbortController>(),currentValue=useRef(value);
 currentValue.current=value;
 useEffect(()=>{onBusyChange?.(reading||extracting);},[reading,extracting,onBusyChange]);
 useEffect(()=>()=>{revision.current++;request.current?.abort();},[]);
 useEffect(()=>{setConsent(false);setDraft(undefined);request.current?.abort();setExtracting(false);},[value.imageUrl]);
 const update=(patch:Partial<QuestionDraft>)=>onChange({...currentValue.current,...patch,reviewed:false});
 async function chooseFile(event:ChangeEvent<HTMLInputElement>){
  const file=event.target.files?.[0];event.target.value='';if(!file)return;
  if(!member){setError('Sign in with a member account to attach or extract an image.');return;}
  const seq=++revision.current;request.current?.abort();setExtracting(false);setReading(true);setError('');setConsent(false);setDraft(undefined);
  try{const imageUrl=await prepareImage(file);if(seq===revision.current)update({imageUrl});}
  catch(e){if(seq===revision.current)setError(e instanceof Error?e.message:'Image could not be opened.');}
  finally{if(seq===revision.current)setReading(false);}
 }
 async function extract(){
  if(!member||!consent||!value.imageUrl||reading||extracting)return;
  const seq=revision.current;const ctrl=new AbortController();request.current?.abort();request.current=ctrl;
  setExtracting(true);setError('');setDraft(undefined);
  const timeout=setTimeout(()=>ctrl.abort(),42000);
  try{
   const response=await fetchApi('/api/v2/question-image/extract',{method:'POST',body:JSON.stringify({image:value.imageUrl,consent:true}),signal:ctrl.signal});
   if(seq!==revision.current||request.current!==ctrl)return;
   const verified=readExtractedQuestion(response?.draft);if(!verified)throw Error('The response could not be validated. Transcribe the image manually instead.');
   setDraft(verified);
  }catch(e){
   if(seq===revision.current&&request.current===ctrl)setError(ctrl.signal.aborted?'Extraction timed out. Your image remains here for manual transcription.':((e as any)?.status===404?'Image extraction is not available on this API version. Transcribe the image manually.':(e as Error).message||'Extraction unavailable. Transcribe manually.'));
  }finally{clearTimeout(timeout);if(request.current===ctrl){request.current=undefined;setExtracting(false);}}
 }
 function changeCase(i:number,patch:Partial<QuestionDraft['tests'][number]>){
  update({tests:value.tests.map((test,index)=>index===i?{...test,...patch}:test)});
 }
 const publicCases=validQuestionCases(value.tests).filter(c=>c.isPublic&&(c.emptyOutput||c.expectedOutput.trim()));
 const privateCount=validQuestionCases(value.tests).filter(c=>!c.isPublic&&(c.emptyOutput||c.expectedOutput.trim())).length;
 return <section className={css.builder} aria-label="Question builder">
  <div className={css.card}><small className={css.eyebrow}>Author studio · original problems</small><h3>Build a clear, fair question</h3>
   <p>Draft the statement, input/output and constraints; add reviewed examples and tests. This helper never solves a problem or publishes a draft automatically.</p>
   <label>Question title<input value={value.title} maxLength={180} placeholder="Find the missing integer" onChange={e=>update({title:e.target.value})}/></label>
   <details className={css.card}><summary>Structured statement helper</summary>
     {([['statement','Problem statement'],['inputFormat','Input format'],['outputFormat','Output format'],['constraints','Constraints']] as const).map(([key,label])=><label key={key}>{label}<textarea rows={3} value={sections[key]} maxLength={key==='statement'?12000:3000} onChange={e=>setSections(prev=>({...prev,[key]:e.target.value}))}/></label>)}
     <p>Use these fields to generate readable sections. The next button replaces the current description; edit the resulting text before adding the question.</p>
     <button type="button" disabled={!sections.statement.trim()} onClick={()=>update({description:formatStatement(sections)})}>Use structured statement</button>
   </details>
   <label>Problem description (HTML or plain text)<textarea className={css.raw} value={value.description} maxLength={24000} placeholder="Describe the task, input, output and constraints…" onChange={e=>update({description:e.target.value})}/></label>
  </div>
  <div className={css.card}>
   <h4>Optional illustration or source image</h4>
   <p>Only add an original or licensed image you have permission to use. It is processed locally into a static, bounded raster with metadata removed. Member accounts can attach it to their contest question.</p>
   <label>Question image<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={!member||reading} onChange={chooseFile}/></label>
   {!member&&<p>Sign in with a member account to attach or extract an image. You can still draft the question manually.</p>}
   {reading&&<p role="status">Preparing illustration locally…</p>}
   {value.imageUrl&&<>
    <AuthoredProblemIllustration image={value.imageUrl}/>
    <button type="button" onClick={()=>{revision.current++;request.current?.abort();setReading(false);setExtracting(false);setDraft(undefined);update({imageUrl:''});}}>Remove image</button>
    <label className={css.check}><input type="checkbox" checked={consent} disabled={extracting} onChange={e=>setConsent(e.target.checked)}/>I have rights to this image and consent to send it to DivineCode's configured Gemini provider for transcription.</label>
    <button type="button" disabled={!member||!consent||reading||extracting} onClick={extract}>{extracting?'Extracting visible text…':'Extract question from image'}</button>
    <p>AI transcription is optional, quota-limited and can misread symbols. The request may be briefly queued. It must not invent tests or answers; the image is never sent unless you click Extract after consenting.</p>
   </>}
   {error&&<p className={css.alert} role="alert">{error}</p>}
   {draft&&<div className={css.card} role="region" aria-label="Extracted draft review">
    <strong>Review extracted draft · unverified</strong>
    <label>Extracted title<input value={draft.title} maxLength={180} onChange={e=>setDraft({...draft,title:e.target.value})}/></label>
    {([['statement','Extracted statement'],['inputFormat','Extracted input'],['outputFormat','Extracted output format'],['constraints','Extracted constraints']] as const).map(([key,label])=><label key={key}>{label}<textarea rows={3} value={draft[key]} maxLength={key==='statement'?12000:3000} onChange={e=>setDraft({...draft,[key]:e.target.value})}/></label>)}
    {draft.examples.map((sample,i)=><div key={i} className={css.columns}><label>Extracted example {i+1} input<textarea value={sample.input} maxLength={2000} onChange={e=>setDraft({...draft,examples:draft.examples.map((x,j)=>i===j?{...x,input:e.target.value}:x)})}/></label><label>Extracted example {i+1} output<textarea value={sample.output} maxLength={2000} onChange={e=>setDraft({...draft,examples:draft.examples.map((x,j)=>i===j?{...x,output:e.target.value}:x)})}/></label></div>)}
    {draft.warnings.map((warning,i)=><p key={i}>{warning}</p>)}
    <p>Applying replaces title and statement text and appends any visible examples as public cases. Examples with empty output require an explicit author check after applying. It does not add hidden tests, run the judge or publish anything.</p>
    <button type="button" disabled={!draft.statement.trim()} onClick={()=>{onChange(applyExtraction(currentValue.current,draft));setSections({statement:draft.statement,inputFormat:draft.inputFormat,outputFormat:draft.outputFormat,constraints:draft.constraints});setDraft(undefined);}}>Apply reviewed extraction to draft</button>
    <button type="button" onClick={()=>setDraft(undefined)}>Discard extraction</button>
   </div>}
  </div>
  <div className={css.card}>
   <h4>Reviewed public and hidden tests</h4>
   <p>Type the exact expected output. Public examples appear to contestants; private tests stay in the judge. This tool does not validate correctness or generate a reference solution.</p>
   {value.tests.map((test,i)=><div className={css.case} key={i}>
    <div className={css.labels}><strong>Test {i+1}</strong><span>{test.isPublic?'Public sample':'Hidden judge case'}</span><button type="button" aria-label={'Remove test '+(i+1)} onClick={()=>{const tests=value.tests.filter((_,j)=>j!==i);update({tests:tests.length?tests:[blankCase()]})}}>Remove</button></div>
    <div className={css.columns}><label>Test {i+1} input<textarea rows={3} value={test.input} maxLength={64000} onChange={e=>changeCase(i,{input:e.target.value})}/></label><label>Test {i+1} expected output<textarea rows={3} value={test.expectedOutput} disabled={test.emptyOutput===true} maxLength={64000} onChange={e=>changeCase(i,{expectedOutput:e.target.value})}/></label></div>
    <label className={css.check}><input type="checkbox" checked={test.emptyOutput===true} onChange={e=>changeCase(i,e.target.checked?{emptyOutput:true,expectedOutput:''}:{emptyOutput:false})}/>Expected output is intentionally empty (Test {i+1})</label>
    <label className={css.check}><input type="checkbox" checked={test.isPublic} onChange={e=>changeCase(i,{isPublic:e.target.checked})}/>Public sample (uncheck for hidden judge case)</label>
   </div>)}
   <button type="button" disabled={value.tests.length>=100} onClick={()=>update({tests:[...value.tests,blankCase()]})}>+ Add test case</button>
   <label>Optional time metadata (seconds)<input type="number" min={0} max={86400} value={value.timeLimit} onChange={e=>update({timeLimit:Number(e.target.value)})}/></label>
   <p>Author checklist: {value.title.trim()?'title ready':'title needed'} · {plainStatement(value.description)?'statement ready':'statement needed'} · {publicCases.length} public · {privateCount} hidden. Check limits, edge cases and independent expected outputs.</p>
   <details className={css.card}><summary>Setter-only reasoning and validation notes</summary><p>Check the intended method, time and space complexity, overflow, empty/minimum and maximum cases. These notes stay in the current browser form, are not sent to the server, and are not a published editorial.</p><label>Private author notes<textarea value={setterNotes} maxLength={8000} onChange={e=>setSetterNotes(e.target.value)} placeholder="Reference approach, expected complexity, independent checks…"/></label></details>
   <label className={css.check}><input type="checkbox" checked={value.reviewed} onChange={e=>onChange({...value,reviewed:e.target.checked})}/>I reviewed the problem, image rights and expected outputs; the draft is ready to add.</label>
  </div>
  <button type="button" aria-expanded={showPreview} onClick={()=>setShowPreview(v=>!v)}>{showPreview?'Hide contestant preview':'Preview contestant view'}</button>
  {showPreview&&<div className={css.card} role="region" aria-label="Contestant preview">
   <small className={css.eyebrow}>Plain-text preview · only public sample tests</small><h3>{value.title||'Untitled question'}</h3>
   <pre className={css.preview}>{plainStatement(value.description)||'No statement yet.'}</pre>
   <AuthoredProblemIllustration image={value.imageUrl}/>
   {publicCases.map((test,i)=><div key={i} className={css.case}><strong>Sample {i+1}</strong><div className={css.columns}><div><small>Input</small><pre className={css.preview}>{test.input||'(empty input)'}</pre></div><div><small>Output</small><pre className={css.preview}>{test.emptyOutput?'(intentionally empty output)':test.expectedOutput}</pre></div></div></div>)}
   <p>Hidden cases are excluded. The live statement applies the platform's HTML safety rules; formatting may differ.</p>
  </div>}
 </section>;
}
