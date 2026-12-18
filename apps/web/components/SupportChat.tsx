import {useEffect,useRef,useState} from 'react';
import {motion} from 'framer-motion';
import {fetchApi, ApiError} from '../lib/api';
import Icon from './Icon';
import styles from './SupportChat.module.css';

type Message = {role:'user'|'ai';text:string;image?:string};
const prompts=['How do I start a mock interview?', 'How do I create a contest?', 'How are ratings calculated?'];

export default function SupportChat({open,close}:{open:boolean;close:()=>void}){
  const [messages,setMessages]=useState<Message[]>([]);
  const [error,setError]=useState('');
  const [input,setInput]=useState('');
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  const draft=useRef<HTMLInputElement>(null);
  const file=useRef<HTMLInputElement>(null);
  const log=useRef<HTMLDivElement>(null);
  const pending=useRef<AbortController|null>(null);
  const reader=useRef<FileReader|null>(null);

  useEffect(()=>()=>{pending.current?.abort();reader.current?.abort();},[]);
  useEffect(()=>{
    if(!open)return;
    draft.current?.focus({preventScroll:true});
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')close();};
    document.addEventListener('keydown',escape);
    return ()=>document.removeEventListener('keydown',escape);
  },[open,close]);
  useEffect(()=>{
    if(log.current)log.current.scrollTop=log.current.scrollHeight;
  },[messages,open,error,busy]);

  async function ask(text:string,image?:string,retry=false){
    if(pending.current||!text.trim())return;
    const request=new AbortController();
    pending.current=request;
    const timeout=setTimeout(()=>request.abort(),55000);
    const history=retry?messages.slice(0,-1):messages;
    setMessages([...history,{role:'user',text,image}]);
    setBusy(true);
    setFailed(false);
    setError('');
    if(!retry)setInput('');
    try {
      const data=await fetchApi('/api/v2/ai/chat',{
        method:'POST',signal:request.signal,
        body:JSON.stringify({message:text,image,history:history.slice(-12).map(m=>({
          role:m.role==='ai'?'model':'user',text:m.text
        }))})
      });
      if(typeof data?.reply!=='string'||!data.reply.trim()||data.reply.startsWith('AI Service Error:'))throw Error();
      setMessages(prev=>[...prev,{role:'ai',text:data.reply}]);
    }catch(e){
      setError(e instanceof ApiError && e.status===429?'Too many messages. Wait a minute, then retry.':
        request.signal.aborted?'The response took too long. Try again.':'Could not get a reply. You can retry your message.');
      setFailed(true);
    }finally{
      clearTimeout(timeout);
      pending.current=null;
      setBusy(false);
    }
  }

  function attach(item?:File){
    if(!item||busy)return;
    if(!['image/png','image/jpeg','image/webp'].includes(item.type)||item.size>4*1024*1024){
      setError('Choose a PNG, JPEG or WebP image up to 4 MB.');
      return;
    }
    const upload=new FileReader();
    reader.current=upload;
    setBusy(true);
    upload.onerror=()=>{setBusy(false);setError('Could not read that image. Choose another file.');};
    upload.onload=()=>void ask(input.trim()||'Help me understand this image.',String(upload.result));
    upload.readAsDataURL(item);
  }
  if(!open)return null;
  const last=messages[messages.length-1];
  return <motion.section className={styles.chat} aria-label="Divine AI" initial={{y:10,opacity:0}} animate={{y:0,opacity:1}}>
    <header><Icon name="chat" size={21}/><strong>Divine AI</strong>
      <button aria-label="Close support chat" onClick={close}><Icon name="close"/></button>
    </header>
    <div className={styles.thread} role="log" aria-live="polite" ref={log}>
      <p>Need a hint or help finding a tool? Ask me here.</p>
      {!messages.length&&prompts.map(q=><button key={q} disabled={busy} onClick={()=>ask(q)}>{q}</button>)}
      {messages.map((m,i)=><p key={i} className={m.role==='user'?styles.mine:undefined}>{m.text}
        {m.image&&<img src={m.image} alt="Your attachment"/>}</p>)}
      {busy&&<p>Thinking…</p>}
      {error&&<p role="alert">{error}</p>}
      {failed&&last&&<button disabled={busy} onClick={()=>ask(last.text,last.image,true)}>Retry message</button>}
    </div>
    <form onSubmit={e=>{e.preventDefault();if(!busy)void ask(input.trim());}}>
      <input ref={file} hidden type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{attach(e.target.files?.[0]);e.target.value='';}}/>
      <button type="button" aria-label="Send an image" disabled={busy} onClick={()=>file.current?.click()}><Icon name="image"/></button>
      <input ref={draft} type="text" maxLength={6000} aria-label="Message" value={input} onChange={e=>setInput(e.target.value)} placeholder="Ask a question…"/>
      <button aria-label="Send support message" disabled={busy||!input.trim()}><Icon name="send"/></button>
    </form>
  </motion.section>;
}
