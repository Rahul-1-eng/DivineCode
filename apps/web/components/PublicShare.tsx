import {useEffect,useState} from 'react';
import {communityShareData,contestShareData,shareComposerLinks} from '../lib/publicShare';
export default function PublicShare({item,kind='contest'}:{item:unknown;kind?:'contest'|'community'}){
 const data=kind==='contest'?contestShareData(item):communityShareData(item);
 const [open,setOpen]=useState(false);
 const [native,setNative]=useState(false);
 const [notice,setNotice]=useState('');
 useEffect(()=>{setNative(typeof navigator.share==='function');},[]);
 useEffect(()=>{setOpen(false);setNotice('');},[data?.url]);
 if(!data)return null;
 const links=shareComposerLinks(data);
 const copy=async()=>{
   try{await navigator.clipboard.writeText(data.url);setNotice('Public link copied.');}
   catch{setNotice('Clipboard unavailable; select and copy the public link below.');}
 };
 const share=async()=>{
   try{await navigator.share({title:data.title,text:data.text,url:data.url});setNotice('Share sheet closed.');}
   catch(err){if(!(err instanceof DOMException&&err.name==='AbortError'))setNotice('Share sheet unavailable. Copy the public link instead.');}
 };
 return <div style={{marginTop:12,minWidth:0}}>
   <button type="button" aria-expanded={open} style={{...pill,color:'var(--accent-primary)'}} onClick={()=>{setOpen(v=>!v);setNotice('');}}>{open?'Close sharing':kind==='contest'?'Share public contest':'Share public tutorial'}</button>
   {open&&<section aria-label={kind==='contest'?'Share contest invitation':'Share tutorial'} style={{padding:12,marginTop:8,border:'1px solid var(--border-color)',borderRadius:12,background:'var(--bg-panel-solid)',minWidth:0}}>
    <strong style={{fontSize:13}}>Invite someone to DivineCode</strong>
    <p style={{fontSize:12,color:'var(--text-muted)',margin:'4px 0 8px'}}>Only public information is included. You choose the recipient and send the message yourself.</p>
    <input readOnly aria-label="Public share link" value={data.url} onFocus={e=>e.target.select()} style={{width:'100%',boxSizing:'border-box',background:'var(--bg-main)',color:'var(--text-main)',border:'1px solid var(--border-color)',borderRadius:8,padding:8,fontSize:12}}/>
    <div style={{display:'flex',flexWrap:'wrap',gap:6,marginTop:8}}>
      <button type="button" onClick={copy} style={pill}>Copy link</button>
      {native&&<button type="button" onClick={share} style={pill}>Device share</button>}
      <a href={links.whatsApp} target="_blank" rel="noopener noreferrer" style={pill}>WhatsApp composer ↗</a>
      <a href={links.mail} style={pill}>Email composer</a>
    </div>
    {!!notice&&<p role="status" style={{fontSize:12,margin:'8px 0 0'}}>{notice}</p>}
   </section>}
 </div>;
}
const pill={display:'inline-flex',alignItems:'center',padding:'7px 10px',borderRadius:9,border:'1px solid var(--border-color)',background:'var(--bg-card)',color:'var(--text-main)',fontSize:12,fontWeight:700,textDecoration:'none',cursor:'pointer'};
