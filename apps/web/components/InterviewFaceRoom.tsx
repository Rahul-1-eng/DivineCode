import {useEffect,useRef,useState} from 'react';
import styles from './InterviewFaceRoom.module.css';
export default function InterviewFaceRoom({speaking,listening,onReadQuestion,disabled}:{speaking:boolean;listening:boolean;onReadQuestion:()=>void;disabled:boolean}){
 const [camera,setCamera]=useState(false),[pending,setPending]=useState(false),[error,setError]=useState('');
 const video=useRef<HTMLVideoElement>(null),stream=useRef<MediaStream|null>(null),generation=useRef(0);
 function stop(){generation.current++;stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;if(video.current)video.current.srcObject=null;setCamera(false);setPending(false);}
 useEffect(()=>{const hidden=()=>{if(document.hidden)stop();};document.addEventListener('visibilitychange',hidden);return()=>{document.removeEventListener('visibilitychange',hidden);stop();};},[]);
 async function enable(){if(pending||camera)return;setError('');setPending(true);const token=++generation.current;
  try{if(!navigator.mediaDevices?.getUserMedia)throw Error('Camera access unavailable.');const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:480},height:{ideal:360}},audio:false});
   if(generation.current!==token||document.hidden){s.getTracks().forEach(t=>t.stop());return;}
   stream.current=s;if(video.current)video.current.srcObject=s;setCamera(true);s.getVideoTracks().forEach(t=>t.addEventListener('ended',()=>{if(stream.current===s)stop();},{once:true}));}
  catch{if(generation.current===token)setError('Camera unavailable or permission denied. You can still interview using voice or text.');}
  finally{if(generation.current===token)setPending(false);}
 }
 return <section className={styles.room} aria-label="Face-to-face mock interview">
  <div className={styles.header}><div><small>DIVINECODE · PRIVATE PRACTICE</small><h3>Face-to-face interview room</h3></div><span className={styles.status}>{listening?'YOU ARE SPEAKING':speaking?'AI SPEAKING':'READY'}</span></div>
  <div className={styles.grid}>
   <div className={styles.tile}><svg viewBox="0 0 320 220" className={styles.avatar} role="img" aria-label="Illustrated AI interviewer avatar"><defs><linearGradient id="interview-bg" x2="1" y2="1"><stop stopColor="#183a56"/><stop offset="1" stopColor="#0b182e"/></linearGradient></defs><rect width="320" height="220" rx="16" fill="url(#interview-bg)"/><circle cx="160" cy="103" r="80" fill="#294b66" opacity=".52"/><path d="M63 220q10-78 97-78t97 78" fill="#3d6980"/><path d="M137 142h46v34l-23 10-23-10" fill="#cb9170"/><rect x="113" y="46" width="94" height="112" rx="45" fill="#e6b18d"/><path d="M111 93Q95 28 158 29Q224 27 210 92L199 65Q158 84 122 65Z" fill="#243044"/><circle cx="141" cy="101" r="4" fill="#263041"/><circle cx="180" cy="101" r="4" fill="#263041"/><path d="M155 119h10" stroke="#bd805e" strokeWidth="2" strokeLinecap="round"/><ellipse className={speaking?styles.talk:undefined} cx="160" cy="133" rx="12" ry="3" fill="#8f554b"/><path d="M143 183l17 12 17-12" fill="none" stroke="#9fcbda" strokeWidth="3"/></svg><span>AI interviewer · illustrated avatar</span></div>
   <div className={styles.tile}><div className={styles.preview}><video ref={video} autoPlay muted playsInline aria-label="Your local camera preview" style={{visibility:camera?'visible':'hidden'}}/>{!camera&&<div className={styles.placeholder}>{pending?'Waiting for camera permission…':'Camera off'}</div>}</div><span>You · local preview only</span></div>
  </div>
  <div className={styles.actions}><button onClick={onReadQuestion} disabled={disabled}>Read question aloud</button><button onClick={camera||pending?stop:enable}>{camera?'Turn camera off':pending?'Cancel camera request':'Enable camera preview'}</button></div>
  <p>Camera is optional, stays on your device, and is not recorded, uploaded or used to evaluate your appearance. Only an answer you choose to submit goes to the existing AI evaluator.</p>{error&&<p role="alert">{error}</p>}
 </section>;
}
