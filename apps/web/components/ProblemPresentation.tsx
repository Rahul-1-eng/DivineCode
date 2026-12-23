import {useEffect,useRef,useState} from 'react';
import type {SyntheticEvent} from 'react';
import {conceptForStatement,safeVideoLink} from '../lib/problemPresentation';
import {youtubeId} from '../lib/practiceResources';
import VideoThumbnail from './VideoThumbnail';
import css from './ProblemPresentation.module.css';

// The API sanitizes statement HTML. A denied/expired image may still fail on
// the browser. Preserve its descriptive alt text and the official source link
// without trying another host, proxy, referrer, or permission workaround.
function replaceFailedImage(image:HTMLImageElement,source?:string){
  if(!image.parentNode)return;
  const placeholder=document.createElement('span');placeholder.className=css.imageFallback;placeholder.setAttribute('role','note');
  const title=document.createElement('strong');title.textContent='Illustration unavailable';
  const description=document.createElement('span');description.textContent=image.alt.trim()?image.alt.slice(0,250):'The source illustration could not be loaded.';
  placeholder.append(title,description);
  if(source){const link=document.createElement('a');link.href=source;link.target='_blank';link.rel='noopener noreferrer';link.textContent='View illustration in original statement ↗';placeholder.append(link);}
  image.replaceWith(placeholder);
}
export function NativeProblemStatement({html,source}:{html:string;source?:string}){
  const root=useRef<HTMLDivElement>(null);
  const onError=(event:SyntheticEvent<HTMLDivElement>)=>{
    if(event.target instanceof HTMLImageElement)replaceFailedImage(event.target,source);
  };
  useEffect(()=>{
    // An image may have failed before React attached its error handler.
    for(const image of Array.from(root.current?.querySelectorAll('img')||[])){
      if(image.complete&&image.naturalWidth===0)replaceFailedImage(image,source);
    }
  },[html,source]);
  return <div ref={root} className={css.statement} onErrorCapture={onError} dangerouslySetInnerHTML={{__html:html}}/>;
}

export function OriginalProblemResource({source,native,copy,onWalkthrough,notice,contest=false}:{source:string;native:boolean;copy?:()=>void;onWalkthrough?:()=>void;notice?:string;contest?:boolean}){
  return <section className={css.resource} aria-label={native?'Official judge workflow':'Original problem resource'}>
    <div className={css.eyebrow}>Original source · official judge</div>
    <h3>{native?(contest?'Code here, submit officially':'Practice here, submit officially'):'Native statement unavailable'}</h3>
    <p>{native?'This workspace includes a statement copy. Open the original to check its official requirements and judge.':'The source site controls how its statement is displayed. Open it in a separate tab instead of a broken embedded frame.'} Keep your DivineCode editor and {contest?'contest workspace':'sample-run tools'} open while reading.</p>
    {!native&&<ol className={css.pathway} aria-label="Problem workflow"><li><span>01 · Read ↗</span>Official statement</li><li><span>02 · Code</span>DivineCode editor</li><li><span>03 · Verify</span>Official judge</li></ol>}
    <p>Sign in on the source platform yourself. Hidden tests and credentials remain there. A local pass is not an official acceptance.</p>
    <div className={css.actions}><a href={source} target="_blank" rel="noopener noreferrer">Open original problem ↗</a>{copy&&<button type="button" onClick={copy}>Copy my code</button>}{onWalkthrough&&<button type="button" onClick={onWalkthrough}>Find walkthroughs</button>}</div>
    {notice&&<p role="status">{notice}</p>}
  </section>;
}
export function PracticeConceptVisual({html}:{html:string}){
  const kind=conceptForStatement(html);if(!kind||/<img\b/i.test(html))return null;
  return <details open className={css.figure}><summary>Concept illustration · {kind}</summary>
    <p>A generic visual example of the data structure named in the statement. This is not the problem’s input, its original image, or a solution hint.</p>
    <figure>
      {kind==='array'&&<svg viewBox="0 0 280 88" role="img" aria-label="Example array, four elements in order: 7, 2, 5, 1">
        {[7,2,5,1].map((n,i)=><g key={i}><rect x={28+i*58} y="18" width="50" height="45" rx="8" fill="var(--bg-panel-solid)" stroke="currentColor" strokeWidth="1.5"/><text x={53+i*58} y="46" fontSize="17" textAnchor="middle" fill="var(--text-main)">{n}</text><text x={53+i*58} y="80" fontSize="11" textAnchor="middle" fill="var(--text-muted)">{i}</text></g>)}
      </svg>}
      {kind==='grid'&&<svg viewBox="0 0 280 118" role="img" aria-label="Example three by four grid of cells">
        {Array.from({length:12},(_,i)=><rect key={i} x={76+i%4*32} y={9+Math.floor(i/4)*32} width="27" height="27" rx="4" fill="var(--bg-panel-solid)" stroke="currentColor" strokeWidth="1.5"/>)}
      </svg>}
      {(kind==='graph'||kind==='tree')&&<svg viewBox="0 0 280 125" role="img" aria-label={kind==='tree'?'Example tree with four connected nodes and no cycles':'Example graph with four nodes and connecting edges'}>
        <g stroke="currentColor" strokeWidth="2" fill="none">{kind==='tree'?<><path d="M140 22 L75 66 M140 22 L205 66 M75 66 L40 108"/></>:<path d="M140 22 L75 66 L40 108 L205 66 L140 22 M75 66 L205 66"/>}</g>
        {[[140,22],[75,66],[205,66],[40,108]].map(([x,y],i)=><g key={i}><circle cx={x} cy={y} r="13" fill="var(--bg-panel-solid)" stroke="currentColor" strokeWidth="1.5"/><text x={x} y={y+4} fontSize="12" textAnchor="middle" fill="var(--text-main)">{String.fromCharCode(65+i)}</text></g>)}
      </svg>}
      <figcaption>Independent example · reference the official statement for the actual task.</figcaption>
    </figure>
  </details>;
}

export function ContestLinkedVideo({raw,available}:{raw:unknown;available:boolean}){
  const [playing,setPlaying]=useState(false);
  const source=safeVideoLink(raw),id=youtubeId(source);
  useEffect(()=>setPlaying(false),[source,available]);
  if(!source)return null;
  return <section className={css.video} aria-label="Linked video explanation">
    <h3>Video explanation</h3>
    {!available?<p>Walkthroughs are available after this rated contest.</p>:<>
      {id&&(playing?<iframe title="Linked video explanation" loading="lazy" src={'https://www.youtube-nocookie.com/embed/'+id} referrerPolicy="strict-origin-when-cross-origin" allow="encrypted-media; picture-in-picture" allowFullScreen/>:<button type="button" className={css.play} onClick={()=>setPlaying(true)} aria-label="Play linked video"><VideoThumbnail id={id}/>▶ Play linked video</button>)}
      {playing&&<button type="button" onClick={()=>setPlaying(false)}>Close video preview</button>}
      <p><a href={id?'https://www.youtube.com/watch?v='+id:source} target="_blank" rel="noopener noreferrer">Open video source ↗</a> · If playback is restricted, use the original site.</p>
    </>}
  </section>;
}
