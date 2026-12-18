import {useEffect,useRef,useState} from 'react';
import Icon from './Icon';

export default function RehearsalRecorder(){
  const [state,setState]=useState<'idle'|'asking'|'recording'|'saving'>('idle');
  const [message,setMessage]=useState('');
  const [clip,setClip]=useState('');
  const generation=useRef(0);
  const recorder=useRef<MediaRecorder|null>(null);
  const media=useRef<MediaStream|null>(null);
  const playback=useRef('');
  const timer=useRef<ReturnType<typeof setTimeout>>();

  function stop(){
    clearTimeout(timer.current);
    if(recorder.current?.state==='recording')recorder.current.stop();
    media.current?.getTracks().forEach(track=>track.stop());
    media.current=null;
  }
  function clear(){
    generation.current++;
    stop();
    if(playback.current)URL.revokeObjectURL(playback.current);
    playback.current='';
  }
  useEffect(()=>{
    const hide=()=>{if(document.hidden){
      if(media.current)stop();
      else {generation.current++;setState('idle');}
    }};
    document.addEventListener('visibilitychange',hide);
    return ()=>{document.removeEventListener('visibilitychange',hide);clear();};
  },[]);

  async function record(){
    setMessage('');
    if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){
      setMessage('Recording is unavailable in this browser. You can still practise aloud or type.');
      return;
    }
    const id=++generation.current;
    setState('asking');
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:true});
      if(id!==generation.current||document.hidden){stream.getTracks().forEach(t=>t.stop());return;}
      media.current=stream;
      const input=new MediaRecorder(stream);
      const chunks:Blob[]=[];
      recorder.current=input;
      input.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      input.onstop=()=>{
        stream.getTracks().forEach(t=>t.stop());
        if(id!==generation.current)return;
        clearTimeout(timer.current);
        media.current=null;
        if(chunks.length){
          playback.current=URL.createObjectURL(new Blob(chunks,{type:input.mimeType||chunks[0].type}));
          setClip(playback.current);
        }else setMessage('No audio captured. Check your microphone and try again.');
        setState('idle');
      };
      input.onerror=()=>{if(id===generation.current)stop();};
      input.start();
      setState('recording');
      timer.current=setTimeout(stop,90000);
    }catch{
      if(id!==generation.current)return;
      clear();
      setState('idle');
      setMessage('Could not use your microphone. Practise aloud or type your answer instead.');
    }
  }

  return <div>
    {clip?<>
      <audio controls src={clip} aria-label="Your practice answer" style={{width:'100%',marginBottom:8}}/>
      <button onClick={()=>{clear();setClip('');}}>Delete recording</button>
    </>:state==='idle'?<button onClick={record}><Icon name="mic"/> Record answer</button>:
      <button disabled={state==='saving'} onClick={()=>{
        if(state==='asking'){clear();setState('idle');}
        else {setState('saving');stop();}
      }}>{state==='asking'?'Cancel microphone request':state==='saving'?'Preparing playback…':'Stop recording'}</button>}
    <p role="status">{message||(state==='recording'?'Recording · stops after 90 seconds or when you leave this tab.':
      'Optional audio stays in this tab. Reviewing your answer deletes the audio.')}</p>
  </div>;
}
