import {useState} from 'react';
import {authoredImageSource} from '../lib/questionBuilder';
export default function AuthoredProblemIllustration({image}:{image:unknown}){
 const src=authoredImageSource(image);
 return src?<Illustration key={src} src={src}/>:null;
}
function Illustration({src}:{src:string}){
 const [failed,setFailed]=useState(false);
 return <figure style={{margin:'16px 0',padding:14,border:'1px solid var(--border-color)',borderRadius:14,background:'var(--bg-card)'}}>
  {failed?<p role="status" style={{color:'var(--text-muted)'}}>The author's illustration could not be displayed. The written problem remains available.</p>:<img src={src} alt="Illustration supplied by the problem author" onError={()=>setFailed(true)} style={{display:'block',maxWidth:'100%',maxHeight:540,objectFit:'contain',margin:'0 auto',borderRadius:8}}/>}
  <figcaption style={{fontSize:12,color:'var(--text-muted)',marginTop:8}}>Author-provided problem illustration</figcaption>
 </figure>;
}
