import {useRef,useState} from 'react';
import css from './Learning.module.css';

type Stroke={color:string;points:string};
export default function Sketchpad(){
  const [color,setColor]=useState('#1265a5');
  const [lines,setLines]=useState<Stroke[]>([]);
  const [open,setOpen]=useState(false);
  const drawing=useRef(false);
  const svg=useRef<SVGSVGElement>(null);
  function draw(event:React.PointerEvent<SVGSVGElement>,start=false){
    if(!drawing.current && !start)return;
    const canvas=event.currentTarget, rect=canvas.getBoundingClientRect();
    const point=Math.round((event.clientX-rect.left)*1000/rect.width)+','+Math.round((event.clientY-rect.top)*600/rect.height);
    if(start){
      drawing.current=true;canvas.setPointerCapture(event.pointerId);
      setLines(old=>[...old,{color,points:point+' '+point}]);
    }else setLines(old=>old.length?[...old.slice(0,-1),{...old[old.length-1],points:old[old.length-1].points+' '+point}]:old);
  }
  function download(){
    if(!svg.current)return;
    const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg.current)],{type:'image/svg+xml'}));
    const a=document.createElement('a');a.href=url;a.download='interview-sketch.svg';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  const dialog=useRef<HTMLDialogElement>(null);
  return <>
    <button onClick={()=>{setOpen(true);dialog.current?.showModal();}} style={{color:'var(--accent-primary)',background:'transparent',border:'1px solid var(--border-color)',padding:'8px 14px',borderRadius:9,cursor:'pointer'}}>Open whiteboard</button>
    <dialog ref={dialog} aria-label="Private sketchpad" onClose={()=>{setOpen(false);drawing.current=false;}} style={{width:'min(920px,90vw)',maxHeight:'90dvh',background:'var(--bg-panel-solid)',color:'var(--text-main)',border:'1px solid var(--border-color)',borderRadius:16}}>
      <strong>System design sketch</strong>
      <p>Private scratch space for this session. Describe your drawing aloud for the interviewer.</p>
      <div className={css.buttons}>
        {['#1265a5','#13775a','#bd332b'].map((c,i)=><button key={c} aria-pressed={color===c} onClick={()=>setColor(c)}>{['Blue','Green','Red'][i]}</button>)}
        <button onClick={()=>setLines(lines.slice(0,-1))}>Undo</button>
        <button onClick={download}>Save sketch</button>
        <button onClick={()=>dialog.current?.close()}>Close</button>
      </div>
      {open && <svg ref={svg} viewBox="0 0 1000 600" style={{width:'100%',aspectRatio:'5/3',touchAction:'none',cursor:'crosshair'}} onPointerDown={e=>draw(e,true)} onPointerMove={e=>draw(e)} onLostPointerCapture={()=>drawing.current=false} onPointerUp={()=>drawing.current=false}>
        <defs><pattern id="dots" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="10" cy="10" r="1" fill="#cbd5e1"/></pattern></defs>
        <rect width="1000" height="600" fill="#f8fafc"/><rect width="1000" height="600" fill="url(#dots)"/>
        {lines.map((l,i)=><polyline key={i} points={l.points} stroke={l.color} strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round"/>)}
      </svg>}
    </dialog>
  </>;
}
