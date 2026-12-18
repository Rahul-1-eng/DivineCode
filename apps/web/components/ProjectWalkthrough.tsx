import {useEffect,useMemo,useRef,useState} from 'react';
import type {Plan} from '../pages/project-mentor';

type Slide = {section:string; title:string; text:string};
const duration=6500;

function paint(ctx:CanvasRenderingContext2D,slides:Slide[],time:number) {
  const current=Math.min(slides.length-1,Math.floor(time/duration));
  const slide=slides[current];
  const background=ctx.createLinearGradient(0,0,1000,530);
  background.addColorStop(0,'#112943');
  background.addColorStop(1,'#0b1427');
  ctx.fillStyle=background;
  ctx.fillRect(0,0,1000,530);
  ctx.fillStyle='#76ecdb';
  ctx.font='bold 22px system-ui';
  ctx.fillText(slide.section.toUpperCase(),54,68,710);
  ctx.textAlign='right';
  ctx.fillText((current+1)+' / '+slides.length,946,68);
  ctx.textAlign='left';

  function lines(text:string,y:number,height:number,limit:number) {
    const words=text.trim().split(/\s+/);
    let row='';
    for(let i=0;i<words.length;i++){
      const next=row?row+' '+words[i]:words[i];
      if(row && ctx.measureText(next).width>890){
        if(--limit===0){ctx.fillText(row+'…',54,y,890);return;}
        ctx.fillText(row,54,y,890);
        y+=height;
        row=words[i];
      }else row=next;
    }
    ctx.fillText(row,54,y,890);
  }
  ctx.fillStyle='#ffffff';
  ctx.font='bold 44px system-ui';
  lines(slide.title,146,53,2);
  ctx.fillStyle='#d5e5f6';
  ctx.font='31px system-ui';
  lines(slide.text,263,42,4);
  ctx.lineWidth=4;
  ctx.fillStyle='#34516e';
  ctx.fillRect(60,457,880,4);
  ctx.fillStyle='#76ecdb';
  ctx.fillRect(60,457,880*time/(slides.length*duration),4);
  for(let i=0;i<slides.length;i++){
    ctx.beginPath();
    ctx.arc(60+880*i/slides.length,459,i===current?11:6,0,Math.PI*2);
    ctx.fillStyle=i<=current?'#76ecdb':'#7190af';
    ctx.fill();
  }
}

export default function ProjectWalkthrough({plan}:{plan:Plan}){
  const slides=useMemo<Slide[]>(()=>[
    {section:'DivineCode · Project goal',title:plan.title,text:plan.outcome},
    {section:'The idea',title:'How it works',text:plan.analogy},
    ...plan.architecture.map(node=>({section:'System map',title:node.name,text:node.responsibility})),
    ...plan.milestones.flatMap((m,i)=>[
      {section:'Milestone '+(i+1),title:m.title,text:m.explanation},
      {section:'Checkpoint '+(i+1),title:m.steps[0]||m.title,text:m.check}
    ])
  ],[plan]);
  const canvas=useRef<HTMLCanvasElement>(null);
  const recorder=useRef<MediaRecorder>();
  const [time,setTime]=useState(0);
  const [playing,play]=useState(false);
  const [recording,record]=useState(false);
  const [message,setMessage]=useState('');
  const length=duration*slides.length;
  const index=Math.min(slides.length-1,Math.floor(time/duration));

  function cancel(){
    const r=recorder.current;
    recorder.current=undefined;
    if(!r)return;
    r.onstop=null;
    if(r.state!=='inactive')r.stop();
    r.stream.getTracks().forEach(track=>track.stop());
  }
  useEffect(()=>{
    cancel();setTime(0);play(false);record(false);setMessage('');
    return cancel;
  },[slides]);
  useEffect(()=>{
    const ctx=canvas.current?.getContext('2d');
    if(ctx)paint(ctx,slides,time);
    if(time>=length){
      play(false);
      if(recorder.current?.state==='recording')recorder.current.stop();
    }
  },[time,slides,length]);
  useEffect(()=>{
    if(!playing)return;
    const timer=setInterval(()=>setTime(t=>Math.min(length,t+100)),100);
    return ()=>clearInterval(timer);
  },[playing,length]);

  function exportVideo(){
    const el=canvas.current;
    if(!el?.captureStream || !window.MediaRecorder?.isTypeSupported('video/webm')){
      setMessage('This browser can play the overview but cannot save WebM video.');return;
    }
    let stream:MediaStream|undefined;
    try{
      const ctx=el.getContext('2d');
      if(!ctx)throw Error();
      paint(ctx,slides,0);
      stream=el.captureStream(10);
      const r=new MediaRecorder(stream,{mimeType:'video/webm',videoBitsPerSecond:1500000});
      recorder.current=r;
      const chunks:Blob[]=[];
      r.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      r.onstop=()=>{
        r.stream.getTracks().forEach(track=>track.stop());
        recorder.current=undefined;record(false);
        if(!chunks.length){setMessage('No video frames were recorded.');return;}
        const url=URL.createObjectURL(new Blob(chunks,{type:'video/webm'}));
        const a=document.createElement('a');
        a.href=url;a.download='project-overview.webm';a.click();
        setTimeout(()=>URL.revokeObjectURL(url),30000);
        setMessage('Video ready. Check your downloads.');
      };
      r.onerror=()=>{cancel();record(false);play(false);setMessage('Video export failed. Try again.');};
      r.start(1000);setTime(0);play(true);record(true);
      setMessage('Saving a silent video in real time. Keep this tab open.');
    }catch{
      stream?.getTracks().forEach(track=>track.stop());
      cancel();setMessage('This browser could not start video export.');
    }
  }
  return <section aria-label="Project walkthrough">
    <h3>Project walkthrough</h3>
    <canvas width={1000} height={530} ref={canvas} aria-hidden="true" style={{width:'100%',display:'block',borderRadius:16}}/>
    <p><strong>{slides[index].title}</strong> · {slides[index].text}</p>
    <input type="range" aria-label="Walkthrough chapter" style={{width:'100%'}} min={1} max={slides.length} value={index+1}
      disabled={recording} onChange={e=>{play(false);setTime((Number(e.target.value)-1)*duration);}}/>
    <div style={{display:'flex',alignItems:'center',flexWrap:'wrap',gap:10}}>
      <button disabled={recording} onClick={()=>{if(time===length)setTime(0);play(!playing);}}>
        {playing?'Pause':time===length?'Replay':'Play overview'}</button>
      <span>{index+1} / {slides.length}</span>
      {recording?<button onClick={()=>{cancel();play(false);record(false);setMessage('Export cancelled.');}}>Cancel export</button>:
        <button onClick={exportVideo}>Save silent video · {Math.ceil(length/1000)}s</button>}
    </div>
    <p role="status">{message}</p>
    <style jsx>{`
      button {font:inherit;border-radius:10px;background:var(--bg-card);color:var(--text-main);border:1px solid var(--border-color);padding:10px 14px;cursor:pointer}
      button:first-child {background:var(--text-main);color:var(--bg-card)}
      p {line-height:1.6;overflow-wrap:anywhere}
      input {accent-color:var(--accent-primary)}
    `}</style>
  </section>;
}
