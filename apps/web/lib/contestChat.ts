import {useEffect,useRef,useState} from 'react';
import type {Socket} from 'socket.io-client';

type Mode='global'|'team';
type Message={id:string;content:string;senderName:string;senderId?:string;createdAt?:string};
type Ack={ok:boolean;error?:string;history?:unknown[]};
type Chat={scope:string;global:Message[];team:Message[];globalReady:boolean;teamReady:boolean;error:string};
const EMPTY=(scope:string):Chat=>({scope,global:[],team:[],globalReady:false,teamReady:false,error:''});
export function chatScope(account:string|undefined, contestId:unknown, teamId:string|undefined, official:boolean) {
  return account && typeof contestId==='string' && official ? JSON.stringify([account,contestId,teamId||null]) : '';
}
export function chatMessage(value:any,contestId:string,teamId:string|null):Message|null {
  if (!value || value.contestId!==contestId || (value.teamId||null)!==teamId || typeof value.id!=='string' ||
      !value.id || value.id.length>128 || typeof value.content!=='string' || !value.content.trim() || value.content.length>2000) return null;
  const sender=typeof value.sender==='string'?value.sender:value.sender?.username||value.sender?.name;
  return {id:value.id,content:value.content,senderName:typeof sender==='string'?sender.slice(0,128):'Participant',
    senderId:typeof value.senderId==='string'?value.senderId:undefined,
    createdAt:typeof value.createdAt==='string'?value.createdAt:undefined};
}
export function mergeChatMessages(current:Message[],incoming:Message[]) {
  const byId=new Map<string,Message>();
  for(const message of [...current,...incoming])byId.set(message.id,message);
  return Array.from(byId.values()).sort((a,b)=>(a.createdAt||'').localeCompare(b.createdAt||'')).slice(-100);
}

export function useContestChat(scope:string,contestId:unknown,teamId?:string) {
  const active=useRef(scope);
  active.current=scope;
  const [chat,setChat]=useState<Chat>(()=>EMPTY(scope));
  const [selected,setSelected]=useState<{scope:string;mode:Mode}>({scope:'',mode:'global'});
  const [draft,setDraftState]=useState({scope:'',global:'',team:''});
  const [pending,setPending]=useState('');
  const sending=useRef(false);
  const state=chat.scope===scope?chat:EMPTY(scope);
  const mode=selected.scope===scope?selected.mode:teamId?'team':'global';
  const signedIn=!!scope;
  const ready=signedIn&&(mode==='global'?state.globalReady:state.teamReady);
  const draftText=draft.scope===scope?draft[mode]:'';
  function change(updater:(previous:Chat)=>Chat) {
    setChat(previous=>active.current===scope?updater(previous.scope===scope?previous:EMPTY(scope)):previous);
  }
  useEffect(()=>{setChat(EMPTY(scope));setDraftState({scope,global:'',team:''});setPending('');sending.current=false;},[scope]);
  function connect(socket:Socket) {
    if (!scope || typeof contestId!=='string') return ()=>{};
    const joinedContest=contestId;
    let alive=true;
    let generation=0;
    const live=()=>alive&&active.current===scope;
    const current=(n:number)=>live()&&socket.connected&&generation===n;
    function disconnected(){generation++;if(live())change(s=>({...s,globalReady:false,teamReady:false,error:'Chat disconnected. Reconnecting…'}));}
    function join() {
      if(!live())return;
      const n=++generation;
      change(s=>({...s,globalReady:false,teamReady:false,error:''}));
      socket.timeout(6000).emit('joinContest',contestId,(err:Error|null,ack?:Ack)=>{
        if(!current(n))return;
        change(s=>({...s,globalReady:!err&&!!ack?.ok,error:err?'Chat join not confirmed. Reconnect and try again.':ack?.ok?s.error:ack?.error||'Chat unavailable.'}));
      });
      if(teamId)socket.timeout(6000).emit('joinTeam',teamId,(err:Error|null,ack?:Ack)=>{
        if(!current(n))return;
        const history=(!err&&ack?.ok&&Array.isArray(ack.history)?ack.history:[]).map(m=>chatMessage(m,joinedContest,teamId)).filter((m):m is Message=>!!m);
        change(s=>({...s,teamReady:!err&&!!ack?.ok,team:mergeChatMessages(history,s.team),
          error:err?'Team chat join not confirmed. Reconnect and try again.':ack?.ok?s.error:ack?.error||'Team chat unavailable.'}));
      });
    }
    function revoked(data:any){if(live()&&data?.contestId===contestId){generation++;change(()=>({...EMPTY(scope),error:'Your contest membership changed. Refresh the contest to reconnect.'}));}}
    function lobby(raw:any){if(!live())return;const value=chatMessage(raw,joinedContest,null);if(value)change(s=>({...s,global:mergeChatMessages(s.global,[value])}));}
    function team(raw:any){if(!live()||!teamId)return;const value=chatMessage(raw,joinedContest,teamId);if(value)change(s=>({...s,team:mergeChatMessages(s.team,[value])}));}
    socket.on('connect',join);socket.on('disconnect',disconnected);socket.on('connect_error',disconnected);
    socket.on('lobbyMessage',lobby);socket.on('teamMessage',team);socket.on('contestChatRevoked',revoked);
    if(socket.connected)join();
    return ()=>{alive=false;socket.off('connect',join);socket.off('disconnect',disconnected);socket.off('connect_error',disconnected);socket.off('lobbyMessage',lobby);socket.off('teamMessage',team);socket.off('contestChatRevoked',revoked);};
  }
  function send(socket:Socket|null) {
    if (!ready || !socket?.connected || sending.current || !draftText.trim() || draftText.length>2000) return;
    sending.current=true;setPending(scope);
    const content=draftText.trim();
    socket.timeout(7000).emit(mode==='team'?'sendTeamMessage':'sendLobbyMessage',
      mode==='team'?{contestId,teamId,content}:{contestId,text:content},(err:Error|null,ack?:Ack)=>{
        if(active.current!==scope)return;
        sending.current=false;setPending('');
        if (!err&&ack?.ok) {
          setDraftState(previous=>previous.scope===scope&&previous[mode]===draftText?{...previous,[mode]:''}:previous);
          change(s=>({...s,error:''}));
        } else change(s=>({...s,error:err?'Delivery not confirmed. Your draft is still here.':ack?.error||'Delivery not confirmed. Your draft is still here.'}));
      });
  }
  return {mode,setMode:(value:Mode)=>{if(value==='global'||teamId)setSelected({scope,mode:value});},messages:ready?state[mode]:[],
    ready,status:!signedIn?'Join the contest to chat.':ready?'Connected':state.error||'Connecting…',error:state.error,
    draft:draftText,setDraft:(text:string)=>setDraftState(previous=>({...(previous.scope===scope?previous:{scope,global:'',team:''}),[mode]:text.slice(0,2000)})),sending:pending===scope&&!!scope,connect,send};
}
