import { useEffect, useState, useRef } from 'react';
import { useSession } from 'next-auth/react';
import { motion, AnimatePresence } from 'framer-motion';
import { useRouter } from 'next/router';
import toast from 'react-hot-toast';
import { fetchApi, getApiBaseUrlForClient, getApiSocketToken, keepSocketAuthFresh } from '../lib/api';
import Icon from './Icon';

type Notice = { id:string; title:string; message:string; createdAt:string; isRead:boolean; link?:string; userId:string };
type Props = { onTicker:(event:string)=>void };

function readIds(key:string): string[] {
  try {
    const ids=JSON.parse(localStorage.getItem(key)||'[]');
    return Array.isArray(ids)?ids.filter(id=>typeof id==='string'):[];
  } catch { return []; }
}

export default function NotificationBell({onTicker}:Props) {
  const {data:session,status}=useSession();
  const router=useRouter();
  const account=session?.user?.email;
  const key='dc:read-notices:'+((session?.user as {id?:string})?.id || session?.user?.name || 'guest');
  const [notices,setNotices]=useState<Notice[]>([]);
  const [open,setOpen]=useState(false);
  const [state,setState]=useState('Loading notifications…');
  const [saving,setSaving]=useState(false);
  const root=useRef<HTMLDivElement>(null);
  const toggle=useRef<HTMLButtonElement>(null);
  const revision=useRef(0);
  const unread=notices.filter(item=>!item.isRead).length;

  useEffect(()=>{
    if(!open)return;
    const outside=(event:Event)=>{if(!root.current?.contains(event.target as Node))setOpen(false);};
    const escape=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){setOpen(false);toggle.current?.focus();}
    };
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('focusin',outside,true);
    document.addEventListener('keydown',escape);
    return ()=>{
      document.removeEventListener('pointerdown',outside,true);
      document.removeEventListener('focusin',outside,true);
      document.removeEventListener('keydown',escape);
    };
  },[open]);

  useEffect(()=>{
    if(status==='loading')return;
    const controller=new AbortController();
    const {signal}=controller;
    let pending=false;
    let stopSocket=()=>{};
    let nextCheck=0;
    async function refresh() {
      if(!account||pending||document.hidden||Date.now()<nextCheck)return;
      pending=true;
      const version=revision.current;
      try {
        const data:Notice[]=await fetchApi('/api/v2/notifications',{signal});
        if(signal.aborted||version!==revision.current)return;
        const read=new Set(readIds(key));
        setNotices(data.map(n=>n.userId==='ALL'&&read.has(n.id)?{...n,isRead:true}:n));
        setState("You're all caught up!");
      } catch {
        if(!signal.aborted)setState('Notifications unavailable. Retrying shortly.');
      } finally {pending=false;nextCheck=Date.now()+15000;}
    }

    // The public ticker and the signed-in notification room share a transport.
    // Keep the socket client out of the initial page bundle.
    void import('socket.io-client').then(({io})=>{
      if(signal.aborted)return;
      const socket=io(getApiBaseUrlForClient(),{
        autoConnect:false,transports:['websocket','polling'],reconnectionDelayMax:5000,timeout:10000,
        auth:account ? cb=>{void getApiSocketToken().then(token=>cb({token}));} : {}
      });
      socket.on('global_ticker',onTicker);
      const stop=account?keepSocketAuthFresh(socket):()=>{};
      if(account){
        socket.on('connect',()=>socket.emit('join-personal-notifications'));
        socket.on('new_notification',(item:Notice)=>{
          revision.current++;
          setNotices(prev=>[item,...prev.filter(n=>n.id!==item.id)].slice(0,50));
          toast.success(item.title);
        });
      }
      stopSocket=()=>{stop();socket.disconnect();};
      socket.connect();
    }).catch(()=>{ /* HTTP refresh remains available. */ });
    const interval=account?setInterval(refresh,30000):undefined;
    if(account){void refresh();document.addEventListener('visibilitychange',refresh);}
    return ()=>{
      controller.abort();
      clearInterval(interval);
      document.removeEventListener('visibilitychange',refresh);
      stopSocket();
    };
  },[account,status,key,onTicker]);

  async function markRead(selected?:Notice) {
    if(saving)return;
    setSaving(true);
    revision.current++;
    const items=selected?[selected]:notices;
    try {
      if(!selected || (!selected.isRead && selected.userId!=='ALL')){
        const path=selected?encodeURIComponent(selected.id)+'/read':'read-all';
        await fetchApi('/api/v2/notifications/'+path,{method:'PUT'});
      }
      const globals=items.filter(n=>n.userId==='ALL').map(n=>n.id);
      if(globals.length) {
        try{localStorage.setItem(key,JSON.stringify(Array.from(new Set([...readIds(key),...globals])).slice(-500)));}catch{}
      }
      const ids=new Set(items.map(n=>n.id));
      setNotices(prev=>prev.map(n=>ids.has(n.id)?{...n,isRead:true}:n));
      if(selected){
        setOpen(false);
        if(selected.link?.startsWith('/')&&!/^\/[\/\\]/.test(selected.link))void router.push(selected.link);
      }
    } catch {toast.error('Could not update notifications. Please retry.');}
    finally {revision.current++;setSaving(false);}
  }

  if(!account)return null;
  return <div className="notifications" ref={root}>
    <button ref={toggle} className="toggle" aria-label={'Notifications, '+unread+' unread'}
      aria-expanded={open} onClick={()=>setOpen(!open)}>
      <Icon name="bell" size={21}/>
      {unread>0&&<span>{unread>9?'9+':unread}</span>}
    </button>
    <AnimatePresence>
      {open&&<motion.section aria-label="Notifications" className="dc-notice-panel"
        initial={{opacity:0,y:5}} animate={{opacity:1,y:0}} exit={{opacity:0,y:5}}>
        <header><strong>Notifications</strong>
          {unread>0&&<button disabled={saving} onClick={()=>markRead()}>Mark all read</button>}
        </header>
        {!notices.length&&<p role="status">{state}</p>}
        {notices.map(n=><button className="item" key={n.id} disabled={saving} onClick={()=>markRead(n)}>
          <strong>{!n.isRead&&<i aria-label="Unread"/>}{n.title}</strong>
          <span>{n.message}</span><time>{new Date(n.createdAt).toLocaleString()}</time>
        </button>)}
      </motion.section>}
    </AnimatePresence>
    <style jsx>{`
      .notifications{position:relative}
      button{color:var(--accent-primary);background:none;cursor:pointer;border:0}
      .toggle{display:grid;place-items:center;color:var(--text-main);position:relative;width:40px;height:40px;border-radius:12px}
      .toggle:hover,.toggle[aria-expanded=true],.item:hover{background:var(--table-hover)}
      .toggle span{position:absolute;top:0;right:0;background:#b52442;color:white;line-height:18px;min-width:18px;border-radius:10px;font-size:11px}
      .notifications :global(.dc-notice-panel){position:absolute;right:-64px;top:48px;z-index:1000;border:1px solid var(--border-color);border-radius:16px;width:min(340px,calc(100vw - 32px));overflow:auto;max-height:min(65vh,440px);background:var(--bg-panel-solid);box-shadow:0 12px 32px #0002}
      header{display:flex;justify-content:space-between;padding:16px;gap:10px}
      p{color:var(--text-muted);padding:10px 16px;font-size:14px;text-align:center}
      .item{display:grid;gap:5px;padding:14px 16px;width:100%;text-align:left;color:var(--text-main);overflow-wrap:anywhere;border-top:1px solid var(--border-color);line-height:1.45}
      .item span,.item time{color:var(--text-muted)}
      i{display:inline-block;width:7px;height:7px;background:var(--accent-primary);border-radius:50%;margin-right:6px}
      @media(max-width:1040px){.notifications :global(.dc-notice-panel){position:fixed;top:88px;right:16px}}
    `}</style>
  </div>;
}
