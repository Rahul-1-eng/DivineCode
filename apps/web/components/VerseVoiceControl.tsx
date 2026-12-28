import {useEffect,useRef,useState} from 'react';
import {parseVerseCommand,type VoiceCommand} from '../lib/verseVoice';
type Recognition={start:()=>void;abort:()=>void;continuous:boolean;interimResults:boolean;lang:string;onresult:((event:any)=>void)|null;onerror:((event:any)=>void)|null;onend:(()=>void)|null};
export default function VerseVoiceControl({onCommand}:{onCommand:(command:VoiceCommand)=>string}){
 const [supported,setSupported]=useState(false),[consent,setConsent]=useState(false),[listening,setListening]=useState(false),[text,setText]=useState(''),[notice,setNotice]=useState('');
 const current=useRef<Recognition|null>(null),timer=useRef<ReturnType<typeof setTimeout>>();
 const handler=useRef(onCommand);handler.current=onCommand;
 function run(value:string){const cmd=parseVerseCommand(value);setNotice(cmd?handler.current(cmd):'Command not recognized. Use an exact example below.');}
 function cancel(){if(timer.current)clearTimeout(timer.current);timer.current=undefined;const r=current.current;current.current=null;if(r){r.onresult=null;r.onerror=null;r.onend=null;try{r.abort();}catch{}}setListening(false);}
 useEffect(()=>{setSupported(!!(window.SpeechRecognition||window.webkitSpeechRecognition));const hidden=()=>{if(document.hidden)cancel();};document.addEventListener('visibilitychange',hidden);return()=>{document.removeEventListener('visibilitychange',hidden);cancel();};},[]);
 function listen(){
  if(!consent||!supported||current.current)return;
  const Ctor=window.SpeechRecognition||window.webkitSpeechRecognition;let r:Recognition;
  try{r=new Ctor();}catch{setNotice('Voice unavailable. Use typed commands.');return;}
  current.current=r;r.continuous=false;r.interimResults=false;r.lang='en-IN';setNotice('Listening for one command…');setListening(true);
  r.onresult=e=>{if(current.current!==r)return;const value=String(e.results?.[0]?.[0]?.transcript||'').slice(0,100);setText(value);cancel();run(value);};
  r.onerror=()=>{if(current.current===r){cancel();setNotice('Microphone or speech recognition unavailable. Use typed commands.');}};
  r.onend=()=>{if(current.current===r){cancel();setNotice('No command received. Try again or type it.');}};
  timer.current=setTimeout(()=>{if(current.current===r){cancel();setNotice('Listening ended. Try again or type a command.');}},8000);
  try{r.start();}catch{cancel();setNotice('Could not start microphone. Use typed commands.');}
 }
 return <details style={{border:'1px solid var(--border-color)',borderRadius:12,padding:12,margin:'10px 0',background:'var(--bg-card)'}}>
  <summary style={{cursor:'pointer',fontWeight:800}}>Voice & text controls</summary>
  <p>One command at a time. Movement is limited to a short step; no background listening. The browser may send microphone audio to its speech recognition provider. DivineCode does not record or upload command audio.</p>
  <label><input type="checkbox" checked={consent} onChange={e=>{setConsent(e.target.checked);if(!e.target.checked)cancel();}}/> Allow browser speech recognition for this session</label>
  <div style={{display:'flex',flexWrap:'wrap',gap:8,marginTop:8}}><button disabled={!supported||!consent||listening} onClick={listen}>Listen for command</button>{listening&&<button onClick={cancel}>Stop microphone</button>}</div>
  {!supported&&<p>Speech recognition is unavailable in this browser. Type a command instead.</p>}
  <form onSubmit={e=>{e.preventDefault();cancel();run(text);}} style={{display:'flex',flexWrap:'wrap',gap:8,marginTop:8}}><input aria-label="Campus command" value={text} onChange={e=>setText(e.target.value)} maxLength={100} placeholder="enter classroom" style={{minWidth:0,flex:'1 1 140px',padding:10,borderRadius:8,border:'1px solid var(--border-color)',background:'var(--bg-panel-solid)',color:'var(--text-main)'}}/><button type="submit">Run command</button></form>
  <p role="status">{notice}</p><small>Examples: move forward, look left, enter classroom, enter cinema, enter dance studio, enter contest room, enter interview room, enter career room, sit down, stand up, interact, exit room, toggle cart, board shuttle, get off shuttle, board skylane, leave skylane, brake, stop, return to plaza, night mode.</small>
 </details>;
}
