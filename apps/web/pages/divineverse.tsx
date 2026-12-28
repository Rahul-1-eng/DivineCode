import {useCallback,useEffect,useRef,useState} from 'react';
import dynamic from 'next/dynamic';
import VerseVoiceControl from '../components/VerseVoiceControl';
import {airPose,airStops,canBoardAir,airExit,type AirPose} from '../lib/verseAir';
import {driveCart,parkedCart,type CartMotion} from '../lib/verseDriving';
import {shuttleStops,shuttlePath,shuttlePose,canBoardShuttle,shuttleExit,type ShuttlePose} from '../lib/verseTransit';
import type {VoiceCommand} from '../lib/verseVoice';
import {useSession} from 'next-auth/react';
import {planKey,validateEvidence,type Evidence} from '../lib/careerCompass';
import {fetchApi} from '../lib/api';
import {landmarks,spawn,nearby,step,cameraInput,canBoard,readCompleted,completeMission,xp,type Vec,type Input} from '../lib/divineVerse';
import css from '../components/DivineVerse.module.css';
import {tourStops,startTour,moveTour,clockTour,cancelTour,tourLimit,formatDuration,type Tour} from '../lib/divineTour';
import {rooms,roomSpawn,roomStep,nearFeature,lessonStep,roomLessons,isBoardRoom,roomsAt,doorwayRoom,nearbySeat,seatExit,type RoomSeat,type RoomId} from '../lib/verseRooms';
const Interior=dynamic(()=>import('../components/VerseInterior'),{ssr:false,loading:()=> <p className={css.loading}>Opening the room…</p>});
const Scene=dynamic(()=>import('../components/VerseScene'),{ssr:false,loading:()=> <p className={css.loading}>Loading the 3D district…</p>});
const directions=[{label:'Move forward',key:'w',dx:0,dz:-1,icon:'↑'},{label:'Move left',key:'a',dx:-1,dz:0,icon:'←'},{label:'Move backward',key:'s',dx:0,dz:1,icon:'↓'},{label:'Move right',key:'d',dx:1,dz:0,icon:'→'}];
const keyMap:Record<string,string>={arrowup:'w',arrowleft:'a',arrowdown:'s',arrowright:'d',w:'w',a:'a',s:'s',d:'d'};
export default function DivineVerse(){
 const {data,status}=useSession();
 if(status==='loading')return <main className={css.shell} role="status">Opening DivineVerse…</main>;
 const scope=planKey(data?.user as {id?:string;email?:string|null},!!data);
 const key=scope?scope.replace('dc:career:v1','dc:divineverse:v1'):null;
 const email=data?.user?.email||'';
 return <World key={key||'unidentified'} storage={key} member={!!data&&!email.endsWith('@guest.invalid')}/>;
}
function MapView({p,completed,night,goal,bus,air}:{p:Vec;completed:string[];night:boolean;goal?:Vec;bus?:ShuttlePose;air?:AirPose}){
 return <svg className={css.map} viewBox="-52 -52 104 104" role="img" aria-label="Virtual campus map showing your avatar">
  <rect x="-52" y="-52" width="104" height="104" rx="4" fill={night?'#203b3c':'#3d6855'}/>
  <path d="M-50 0H50M0-50V50" stroke="#304250" strokeWidth="10"/>
  <path d="M-50 0H50M0-50V50" stroke="#9b9f93" strokeWidth=".3" strokeDasharray="3 3"/>
  <path d="M-25 -16V16M25 -16V16M-25 -14H25M-25 14H25" stroke="#435665" strokeWidth="5" fill="none"/>
  <rect x="-11.5" y="-11.5" width="23" height="23" rx="3" fill="#869e96"/>
  <circle r="5" fill="#c8d6cf"/><circle r="3.6" fill="#439bb7"/>
  {landmarks.map((b,i)=><g key={b.id}><rect x={b.x-b.w/2-1} y={b.z-b.d/2-1} width={b.w+2} height={b.d+2} rx="1.5" fill="#132a36"/>
  <rect x={b.x-b.w/2} y={b.z-b.d/2} width={b.w} height={b.d} rx="1" fill={b.color} fillOpacity=".9"/>
  <path d={'M'+(b.x-b.w/2+2)+' '+(b.z-2)+'h'+(b.w-4)} stroke="#eefbff" strokeWidth="1" opacity=".65"/>
  <circle cx={b.gate.x} cy={b.gate.z} r="2.3" fill={completed.includes(b.id)?'#95fbc8':'#f6c75a'}/>
  <text x={b.x} y={b.z+2} textAnchor="middle" fill="#172b3b" fontSize="4.5" fontWeight="900">{i+1}</text></g>)}
  <rect x="-7" y="39.5" width="14" height="7" rx="1" fill="#f1c58d" stroke="#263946" strokeWidth=".6"/><text x="0" y="44" fontSize="3" textAnchor="middle" fontWeight="800" fill="#18364a">HOSTEL</text>
  {air&&<g><path d={`M${airStops[0].point.x} ${airStops[0].point.z}L${airStops[1].point.x} ${airStops[1].point.z}`} stroke="#efdf9b" strokeWidth=".7" strokeDasharray="2 2"/>{airStops.map(s=><g key={s.name}><rect x={s.point.x-3} y={s.point.z-2.5} width="6" height="5" rx="1" fill="#34495f" stroke="#efdf9b" strokeWidth=".5"/><text x={s.point.x} y={s.point.z+1} textAnchor="middle" fontSize="3" fill="#fff1bd">H</text></g>)}<g transform={`translate(${air.x} ${air.z}) rotate(${-air.heading*180/Math.PI})`}><path d="M0 -4 L1 -1 L4 0 L4 1 L1 1 L1 3 L2 4 L-2 4 L-1 3 L-1 1 L-4 1 L-4 0 L-1 -1 Z" fill="#fff1b9" stroke="#3e5871" strokeWidth=".4"/></g></g>}
  {bus&&<g><polyline points={shuttlePath.concat(shuttlePath[0]).map(p=>p.x+','+p.z).join(' ')} stroke="#63c9e7" strokeWidth=".6" strokeDasharray="2 1" fill="none" opacity=".75"/>{shuttleStops.map(s=><rect key={s.name} x={s.point.x-1.3} y={s.point.z-1.3} width="2.6" height="2.6" rx=".5" fill="#55ccdb"/>)}<rect x={bus.x-2} y={bus.z-1.3} width="4" height="2.6" rx=".6" fill="#f0f8ff" stroke="#0779ad" strokeWidth=".7"/></g>}
  {goal&&<g><path d={`M${p.x} ${p.z}L${goal.x} ${goal.z}`} stroke="#ffe38b" strokeWidth=".7" strokeDasharray="2 2"/><circle cx={goal.x} cy={goal.z} r="4" fill="none" stroke="#ffe38b" strokeWidth="1.3"/></g>}
  <circle cx={p.x} cy={p.z} r="2.4" fill="#f3fdff" stroke="#083d59" strokeWidth=".8"/><text x="-47" y="-44" fontSize="4" fill="white">N ↑</text>
 </svg>;
}
function World({storage,member}:{storage:string|null;member:boolean}){
 const [mode,setMode]=useState<'map'|'3d'>('map');const [error,setError]=useState('');
 const [position,setPosition]=useState<Vec>(spawn);const pos=useRef<Vec>({...spawn});
 const movement=useRef<Input>({dx:0,dz:0}),keys=useRef(new Set<string>()),fast=useRef(false),night=useRef(false);
 const transitClock=useRef(0),riding=useRef(false);
 const airClock=useRef(0),airRiding=useRef(false);
 const [onAirRide,setOnAirRide]=useState(false),[air,setAir]=useState<AirPose>(()=>airPose(0));
 const onAir=useCallback((p:AirPose)=>setAir(p),[]);
 const leaveFlight=useCallback(()=>{if(airRiding.current){const a=airPose(airClock.current);pos.current={...airStops[a.stop].exit};setPosition(pos.current);}airRiding.current=false;setOnAirRide(false);},[]);
 const [onBus,setOnBus]=useState(false),[bus,setBus]=useState<ShuttlePose>(()=>shuttlePose(0));
 const onTransit=useCallback((p:ShuttlePose)=>setBus(p),[]);
 const leaveRide=useCallback(()=>{riding.current=false;setOnBus(false);},[]);
 const cart=useRef(false),yaw=useRef(0),overview=useRef(false);
 const cartMotion=useRef<CartMotion>(parkedCart()),[cartSpeed,setCartSpeed]=useState(0);
 const onCartSpeed=useCallback((speed:number)=>setCartSpeed(Math.round(speed*10)/10),[]);
 const [tour,setTour]=useState<Tour|null>(null),destination=useRef<Vec|null>(null);
 const goal=tour?.status==='active'?tourStops[tour.next]:undefined;
 useEffect(()=>{destination.current=goal?.point??null;},[goal]);
 useEffect(()=>{if(tour?.status!=='active')return;const id=setInterval(()=>setTour(t=>t?clockTour(t,performance.now()):t),250);return()=>clearInterval(id);},[tour?.status]);
 const [room,setRoom]=useState<RoomId|null>(null),[roomPosition,setRoomPosition]=useState<Vec>(roomSpawn);
 const roomPos=useRef<Vec>({...roomSpawn}),slide=useRef(0),playing=useRef(false),dancing=useRef(false);
 const seated=useRef<RoomSeat|null>(null),[isSeated,setSeated]=useState(false);
 const availableSeat=room?nearbySeat(roomPosition,room):undefined;
 const [page,setPage]=useState(0),[isPlaying,setPlaying]=useState(false),[isDancing,setDancing]=useState(false);
 const onRoomPosition=useCallback((p:Vec)=>{setRoomPosition(prev=>prev.x===p.x&&prev.z===p.z?prev:p);},[]);
 const [driving,setDriving]=useState(false),[highView,setHighView]=useState(false),[cameraHeading,setCameraHeading]=useState(0);
 const drag=useRef<{id:number;x:number}|null>(null);
 const [isNight,setNight]=useState(false);const [sprint,setSprint]=useState(false);
 const [done,setDone]=useState<string[]>([]);const [ready,setReady]=useState(false);const [storageError,setStorageError]=useState(false);
 const [active,setActive]=useState<string|null>(null);const [choice,setChoice]=useState<number|null>(null);const [feedback,setFeedback]=useState('');
 const [evidence,setEvidence]=useState<Evidence>();const [evidenceError,setEvidenceError]=useState('');const [busy,setBusy]=useState(false);const read=useRef<AbortController>();
 const viewport=useRef<HTMLDivElement>(null);const missionPanel=useRef<HTMLElement>(null);
 const target=nearby(position);const entries=target?roomsAt(target.id):[];const board=!!room&&isBoardRoom(room);const lessons=room?roomLessons(room):[];const mission=landmarks.find(b=>b.id===active);
 const stop=useCallback(()=>{keys.current.clear();movement.current={dx:0,dz:0};cartMotion.current=parkedCart(cartMotion.current.heading);setCartSpeed(0);},[]);
 const leaveCart=useCallback(()=>{if(cart.current){yaw.current=((cartMotion.current.heading+Math.PI+yaw.current)%(2*Math.PI)+2*Math.PI)%(2*Math.PI);setCameraHeading((Math.round(yaw.current*180/Math.PI)+360)%360);}cart.current=false;cartMotion.current=parkedCart(cartMotion.current.heading);setCartSpeed(0);setDriving(false);},[]);
 const failure=useCallback(()=>{stop();leaveFlight();leaveRide();leaveCart();setRoom(null);seated.current=null;setSeated(false);playing.current=false;dancing.current=false;setPlaying(false);setDancing(false);setTour(cancelTour);setMode('map');setError('3D graphics are unavailable on this device. Explore all missions using the 2D campus map.');},[stop,leaveCart,leaveRide,leaveFlight]);
 const onPosition=useCallback((p:Vec)=>{setPosition(prev=>prev.x===p.x&&prev.z===p.z?prev:p);setTour(t=>t?moveTour(t,p,performance.now()):t);},[]);
 useEffect(()=>{
  try{setDone(storage?readCompleted(localStorage.getItem(storage)):[]);setStorageError(!storage);}catch{setStorageError(true);}
  setReady(true);
  const sync=(e:StorageEvent)=>{if(storage&&(e.key===storage||e.key===null))setDone(readCompleted(e.newValue));};
  window.addEventListener('storage',sync);window.addEventListener('blur',stop);
  const hidden=()=>{if(document.hidden)stop();};document.addEventListener('visibilitychange',hidden);
  return()=>{stop();window.removeEventListener('blur',stop);document.removeEventListener('visibilitychange',hidden);window.removeEventListener('storage',sync);read.current?.abort();read.current=undefined;};
 },[storage,stop]);
 useEffect(()=>{if(mode==='3d')viewport.current?.focus();else stop();},[mode,stop]);
 useEffect(()=>{if(active){missionPanel.current?.scrollIntoView({block:'nearest'});missionPanel.current?.focus({preventScroll:true});}},[active]);
 function changeControl(key:string,pressed:boolean){
  if(riding.current||airRiding.current||seated.current){stop();return;}
  if(pressed)keys.current.add(key);else keys.current.delete(key);
  const k=keys.current;
  movement.current={dx:Number(k.has('d'))-Number(k.has('a')),dz:Number(k.has('s'))-Number(k.has('w'))};
 }
 function turnCamera(delta:number){yaw.current=(yaw.current+delta)%(2*Math.PI);setCameraHeading((Math.round(yaw.current*180/Math.PI)+360)%360);}
 function leaveRoom(){stop();leaveFlight();leaveRide();setRoom(null);seated.current=null;setSeated(false);playing.current=false;dancing.current=false;setPlaying(false);setDancing(false);viewport.current?.focus();}
 function enterRoom(id:RoomId,direct=false){const building=landmarks.find(b=>b.id===rooms[id].place);if(!building)return;
  if((riding.current||airRiding.current)&&!direct)return;
  leaveFlight();leaveRide();if(!direct&&(mode!=='3d'||(nearby(pos.current)?.id!==building.id&&doorwayRoom(pos.current)!==id)))return;
  if(direct){pos.current={...building.gate};setPosition(pos.current);setMode('3d');setError('');}
  else{pos.current={...building.gate};setPosition(pos.current);}
  stop();leaveCart();setTour(cancelTour);setActive(null);seated.current=null;setSeated(false);roomPos.current={...roomSpawn};setRoomPosition(roomPos.current);slide.current=0;setPage(0);playing.current=false;dancing.current=false;setPlaying(false);setDancing(false);yaw.current=0;setCameraHeading(0);setRoom(id);viewport.current?.scrollIntoView({block:'center'});viewport.current?.focus({preventScroll:true});}
 useEffect(()=>{
  if(mode!=='3d'||room||driving||onBus||onAirRide||tour?.status==='active')return;
  const id=doorwayRoom(position);if(id)enterRoom(id);
 },[mode,room,driving,onBus,onAirRide,position,tour?.status]);
 function toggleSeat(){if(!room)return;stop();
  if(seated.current){roomPos.current=seatExit(seated.current,room);seated.current=null;setSeated(false);}
  else{const s=nearbySeat(roomPos.current,room);if(!s)return;seated.current=s;roomPos.current={...s.position};setSeated(true);yaw.current=0;setCameraHeading(0);}
  setRoomPosition({...roomPos.current});viewport.current?.focus({preventScroll:true});
 }
 function roomAction(){if(!room||(!seated.current&&!nearFeature(roomPos.current,room)))return;if(board){slide.current=lessonStep(slide.current,1);setPage(slide.current);}else if(room==='cinema'){playing.current=!playing.current;setPlaying(playing.current);}else{dancing.current=!dancing.current;setDancing(dancing.current);}}
 function toggleCart(){if(room||riding.current||airRiding.current)return;stop();if(cart.current){leaveCart();}else if(canBoard(pos.current)){cartMotion.current=parkedCart(yaw.current+Math.PI);yaw.current=0;setCameraHeading(0);cart.current=true;setDriving(true);}viewport.current?.focus();}
 function travelHostel(){leaveRoom();stop();leaveCart();setTour(cancelTour);pos.current={...airStops[0].exit};setPosition(pos.current);setActive(null);setError('');setMode('3d');viewport.current?.scrollIntoView({block:'center'});}
 function boardAir(){if(mode!=='3d'||room||cart.current||riding.current||airRiding.current)return;const a=airPose(airClock.current);if(!canBoardAir(pos.current,a))return;stop();leaveCart();setTour(cancelTour);setActive(null);airRiding.current=true;setOnAirRide(true);pos.current={x:a.x,z:a.z};setPosition(pos.current);viewport.current?.focus();}
 function leaveAir(){if(!airRiding.current)return;const p=airExit(airPose(airClock.current));if(!p)return;stop();leaveFlight();pos.current=p;setPosition(p);viewport.current?.focus();}
 function goToShuttleStop(){leaveRoom();stop();leaveCart();setTour(cancelTour);pos.current={...shuttleStops[0].exit};setPosition(pos.current);setActive(null);setError('');setMode('3d');viewport.current?.scrollIntoView({block:'center'});}
 function boardBus(){if(mode!=='3d'||room||cart.current||riding.current||airRiding.current)return;const b=shuttlePose(transitClock.current);if(!canBoardShuttle(pos.current,b))return;stop();leaveCart();setTour(cancelTour);setActive(null);riding.current=true;setOnBus(true);pos.current={x:b.x,z:b.z};setPosition(pos.current);viewport.current?.focus();}
 function leaveBus(){if(!riding.current)return;const p=shuttleExit(shuttlePose(transitClock.current));if(!p)return;stop();leaveRide();pos.current=p;setPosition(p);viewport.current?.focus();}
 function beginTour(timed:boolean){leaveRoom();stop();leaveCart();pos.current={...spawn};setPosition(pos.current);setActive(null);setTour(startTour(performance.now(),timed));setMode('3d');setError('');viewport.current?.focus();}
 function travel(id:string){
  const b=landmarks.find(l=>l.id===id);if(!b)return;leaveRoom();stop();leaveCart();setTour(cancelTour);pos.current={...b.gate};setPosition(pos.current);setActive(id);setChoice(null);setFeedback('');
 }
 function openMission(id:string){if(riding.current||airRiding.current)return;stop();leaveCart();setActive(id);setChoice(null);setFeedback('');}
 function voiceCommand(command:VoiceCommand):string{
  if(command.kind==='stop'){stop();return airRiding.current?'Wait until landing.':riding.current?'Wait for the next stop to get off.':'Movement stopped.';}
  if(command.kind==='room'){enterRoom(command.id,true);return 'Entering '+rooms[command.id].title+'.';}
  if(command.kind==='day'||command.kind==='night'){night.current=command.kind==='night';setNight(night.current);return 'Lighting updated.';}
  if(command.kind==='plaza'){leaveRoom();stop();leaveCart();setTour(cancelTour);pos.current={...spawn};setPosition(pos.current);setMode('3d');return 'Returning to plaza.';}
  if(mode!=='3d')return 'Enter 3D or choose a room first.';
  if(command.kind==='boardAir'){if(room||cart.current||riding.current||airRiding.current||!canBoardAir(pos.current,airPose(airClock.current)))return 'Walk to a landed Skylane shuttle.';boardAir();return 'Boarding Skylane.';}
  if(command.kind==='leaveAir'){if(!airRiding.current)return 'You are not on Skylane.';if(!airExit(airPose(airClock.current)))return 'Wait until landing.';leaveAir();return 'Disembarking Skylane.';}
  if(command.kind==='boardBus'){if(room||cart.current||riding.current||airRiding.current||!canBoardShuttle(pos.current,shuttlePose(transitClock.current)))return 'Get near a stopped shuttle on foot.';boardBus();return 'Boarding shuttle.';}
  if(command.kind==='leaveBus'){if(!riding.current)return 'You are not riding the shuttle.';if(!shuttleExit(shuttlePose(transitClock.current)))return 'Wait until the shuttle stops.';leaveBus();return 'Leaving shuttle.';}
  if(command.kind==='sit'||command.kind==='stand'){if(!room)return 'Enter a room first.';if(command.kind==='sit'&&seated.current)return 'Already seated.';if(command.kind==='stand'&&!seated.current)return 'Already standing.';if(!seated.current&&!nearbySeat(roomPos.current,room))return 'Walk to a gold seat marker.';const was=!!seated.current;toggleSeat();return was?'Standing.':'Seated.';}
  if(command.kind==='exit'){if(!room)return 'You are already outside.';leaveRoom();return 'Returning to campus.';}
  if(command.kind==='look'){turnCamera(command.delta);return 'Camera turned.';}
  if(command.kind==='cart'){if(airRiding.current)return 'Wait until landing.';if(riding.current)return 'Get off the shuttle at a stop first.';if(room)return 'Exit the room first.';if(!cart.current&&!canBoard(pos.current))return 'Move to an open road to board.';toggleCart();return 'Cart mode changed.';}
  if(command.kind==='action'){if(airRiding.current){if(!airExit(airPose(airClock.current)))return 'Wait until landing.';leaveAir();return 'Disembarking Skylane.';}if(riding.current){if(!shuttleExit(shuttlePose(transitClock.current)))return 'Wait until the shuttle stops.';leaveBus();return 'Leaving shuttle.';}if(room){if(!seated.current&&!nearFeature(roomPos.current,room))return 'Move closer to the activity.';roomAction();return 'Indoor activity updated.';}const b=nearby(pos.current);if(!b)return 'Move closer to a building.';const id=roomsAt(b.id)[0];if(id)enterRoom(id);else openMission(b.id);return 'Opening nearby building.';}
  if(command.kind==='move'){
   if(airRiding.current||riding.current)return 'You are a shuttle passenger.';if(seated.current)return 'Stand up before walking.';stop();const input={dx:command.dx,dz:cart.current&&command.dx!==0&&command.dz===0?-.5:command.dz};for(let i=0;i<12;i++){if(room)roomPos.current=roomStep(roomPos.current,input,yaw.current,.05,room);else if(cart.current){const r=driveCart(pos.current,cartMotion.current,input,.05);pos.current=r.position;cartMotion.current=r.motion;}else pos.current=step(pos.current,cameraInput(input,yaw.current),.05,fast.current,false);}
   if(room)setRoomPosition({...roomPos.current});else onPosition({...pos.current});if(cart.current){cartMotion.current=parkedCart(cartMotion.current.heading);setCartSpeed(0);}return 'Moved a short step.';}
  return 'Command unavailable.';
 }
 function submit(){
  if(!mission||choice===null||!ready)return;
  let previous=done;
  if(storage)try{previous=readCompleted(localStorage.getItem(storage));}catch{}
  const result=completeMission(previous,mission.id,choice);
  setFeedback(result.correct?'Mission complete! '+mission.explanation:'Not quite. Think it through and try again.');
  if(result.correct){
   setDone(result.completed);
   try{if(!storage)throw Error();localStorage.setItem(storage,JSON.stringify(result.completed));setStorageError(false);}catch{setStorageError(true);}
  }
 }
 async function loadEvidence(){
  if(!member||read.current)return;const ctrl=new AbortController();read.current=ctrl;setBusy(true);setEvidence(undefined);setEvidenceError('');
  const timer=setTimeout(()=>ctrl.abort(),20000);
  try{const data=validateEvidence(await fetchApi('/api/v2/training/evidence',{signal:ctrl.signal,cache:'no-store',requireVerifiedAuth:true}));if(!data)throw Error('Evidence unavailable.');if(read.current===ctrl)setEvidence(data);}
  catch{if(read.current===ctrl)setEvidenceError('Could not load your private evidence. Try again later.');}
  finally{clearTimeout(timer);if(read.current===ctrl){read.current=undefined;setBusy(false);}}
 }
 return <main className={css.shell}>
  <header className={css.hero}><div><small>DIVINEVERSE / CHAPTER 01</small><h1>Welcome to the <span>learning district.</span></h1><p>Explore an original virtual university, meet mentors, complete knowledge missions and move directly into real coding practice.</p></div><div className={css.badge}><span>EXPLORER XP</span><strong>{xp(done)}</strong><progress value={done.length} max={landmarks.length} aria-label="Campus knowledge missions completed"/><small>{done.length} / {landmarks.length} missions · local game progress</small></div></header>
  <section className={css.world} aria-label="Campus explorer">
   <div className={css.toolbar}><div><strong>{isNight?'NIGHT':'DAY'} · ENGINEERING DISTRICT</strong><small>Single-player · simulated pedestrians</small></div><div className={css.buttons}>
    <button aria-pressed={mode==='map'} onClick={()=>{leaveRoom();setMode('map');stop();leaveCart();setTour(cancelTour);}}>2D map</button><button aria-pressed={mode==='3d'} onClick={()=>{setError('');setMode('3d');}}>Enter 3D</button><button aria-pressed={isNight} onClick={()=>{night.current=!isNight;setNight(!isNight);}}>{isNight?'Day mode':'Night mode'}</button>
   </div></div>
   {error&&<p role="alert" className={css.notice}>{error}</p>}
   <VerseVoiceControl onCommand={voiceCommand}/>
   {!room&&<div className={css.entryDesk} aria-label="Quick building entry"><strong>Go inside a building</strong><p>Tap any room to travel straight inside, or walk to the marked doorway in 3D.</p><div>{(Object.keys(rooms) as RoomId[]).map(id=><button key={id} onClick={()=>enterRoom(id,true)}>Go inside {rooms[id].title.toLowerCase()}</button>)}</div></div>}
   <div className={css.play}>
    <div className={css.viewport} ref={viewport} tabIndex={mode==='3d'?0:-1} aria-label="Campus movement area" onBlur={stop}
      onKeyDown={e=>{if(mode!=='3d')return;const key=keyMap[e.key.toLowerCase()];if(key){e.preventDefault();changeControl(key,true);}else if(e.key.toLowerCase()==='q'||e.key.toLowerCase()==='r'){e.preventDefault();turnCamera(e.key.toLowerCase()==='q'?-Math.PI/8:Math.PI/8);}else if(e.key===' '&&cart.current){e.preventDefault();stop();}else if(e.key.toLowerCase()==='f'){e.preventDefault();if(!e.repeat)toggleCart();}else if(e.key.toLowerCase()==='g'){e.preventDefault();if(!e.repeat){if(airRiding.current)leaveAir();else boardAir();}}else if(e.key.toLowerCase()==='b'){e.preventDefault();if(!e.repeat){if(riding.current)leaveBus();else boardBus();}}else if(e.key.toLowerCase()==='c'&&room){e.preventDefault();if(!e.repeat)toggleSeat();}else if(e.key.toLowerCase()==='e'){e.preventDefault();if(riding.current||airRiding.current)return;if(room){if(!e.repeat)roomAction();}else{const b=nearby(pos.current);if(b&&!e.repeat){const id=roomsAt(b.id)[0];if(id)enterRoom(id);else openMission(b.id);}}}}}
      onKeyUp={e=>{const key=keyMap[e.key.toLowerCase()];if(key)changeControl(key,false);}}
      onPointerDown={e=>{if(mode==='3d'&&e.target instanceof HTMLCanvasElement){drag.current={id:e.pointerId,x:e.clientX};e.currentTarget.setPointerCapture(e.pointerId);viewport.current?.focus();}}}
      onPointerMove={e=>{if(drag.current?.id===e.pointerId){const dx=e.clientX-drag.current.x;drag.current.x=e.clientX;turnCamera(-dx*.009);}}}
      onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}} onLostPointerCapture={()=>{drag.current=null;}}>
      {mode==='3d'&&room?<Interior key={room} room={room} position={roomPos} input={movement} yaw={yaw} slide={slide} playing={playing} dancing={dancing} seated={seated} onPosition={onRoomPosition} onFailure={failure}/>:mode==='3d'?<Scene airClock={airClock} airRiding={airRiding} onAir={onAir} cartMotion={cartMotion} onCartSpeed={onCartSpeed} transitClock={transitClock} riding={riding} onTransit={onTransit} position={pos} input={movement} fast={fast} night={night} cart={cart} yaw={yaw} overview={overview} destination={destination} onPosition={onPosition} onFailure={failure}/>:<MapView p={position} completed={done} night={isNight} goal={goal?.point} bus={bus} air={air}/>}
      <div className={css.coords}>{room?'INDOOR POSITION':onAirRide?'AIR POSITION':'VIRTUAL POSITION'} · {Math.round(room?roomPosition.x:position.x)}, {Math.round(room?roomPosition.z:position.z)}{onAirRide?' · ALT '+Math.round(air.altitude):''}</div>
      {mode==='3d'&&goal&&<div className={css.objective}><small>CHECKPOINT {tour!.next+1}/{tourStops.length}</small><strong>{goal.name}</strong><span>{Math.round(Math.hypot(position.x-goal.point.x,position.z-goal.point.z))} virtual units · {tour!.timed?formatDuration(tourLimit-tour!.elapsed):'Free roam'}</span></div>}
      {mode==='3d'&&room&&room!=='dance'&&(isSeated||availableSeat)&&<div className={css.doorPrompt}><strong>{isSeated?'SEATED':'SEAT IN REACH'}</strong><button onClick={toggleSeat}>{isSeated?'Stand from seat':'Sit at nearby seat'}</button>{isSeated&&<button onClick={roomAction} disabled={board&&page===lessons.length-1}>{board?'Advance board':isPlaying?'Pause film':'Play film'}</button>}</div>}
      {mode==='3d'&&!room&&!onBus&&!onAirRide&&entries.length>0&&<div className={css.doorPrompt}><strong>DOOR OPEN</strong>{entries.map(id=><button key={id} onClick={()=>enterRoom(id)}>Open door: {rooms[id].title}</button>)}</div>}
      {mode==='3d'&&<div className={css.hud}><strong>{room?(isSeated?'SEATED · '+rooms[room].title:rooms[room].title):onAirRide?'SKYLANE PASSENGER':onBus?'SHUTTLE PASSENGER':driving?'CAMPUS CART':'ON FOOT'}</strong><span>CAM {cameraHeading}°</span>{driving&&<span aria-label="Cart speed">{cartSpeed===0?'PARKED':(cartSpeed<0?'REVERSE ':'DRIVE ')+Math.abs(cartSpeed).toFixed(1)+' u/s'}</span>}</div>}
    </div>
    <aside className={css.radar}><h2>District map</h2><MapView p={position} completed={done} night={isNight} goal={goal?.point} bus={bus} air={air}/><p>White: you · Gold: mission · Green: cleared</p><p>{goal?'Checkpoint: '+goal.name:target?target.name+' nearby':'Explore or fast travel to a landmark.'}</p>{room?<button onClick={leaveRoom}>Exit room to campus</button>:<><button disabled={!target||onBus||onAirRide} onClick={()=>target&&openMission(target.id)}>Talk to mentor</button>{mode==='3d'&&!onBus&&!onAirRide&&Object.entries(rooms).filter(([,r])=>r.place===target?.id).map(([id,r])=><button key={id} onClick={()=>enterRoom(id as RoomId)}>Enter {r.title.toLowerCase()}</button>)}</>}</aside>
   </div>
   {mode==='3d'&&<div className={css.controls}><div><strong>{driving?'Cart driving':'Movement'}</strong><p>{driving?'W/↑ accelerates, S/↓ brakes and reverses, A/D steer while moving. Space or Brake stops the cart.':'WASD / arrows move relative to the camera.'} Drag the scene or use Q / R to look. Walk to a doorway to enter, or tap Open door nearby. E enters the default room; F boards or exits the cart. B boards the bus; G boards the air shuttle.</p></div><div className={css.dpad}>{directions.map(d=><button key={d.key} aria-label={d.label} disabled={onBus||onAirRide||isSeated} onPointerDown={e=>{e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);changeControl(d.key,true);}} onPointerUp={()=>changeControl(d.key,false)} onPointerCancel={()=>changeControl(d.key,false)} onLostPointerCapture={()=>changeControl(d.key,false)} onClick={e=>{if(e.detail===0&&!onBus&&!onAirRide&&!seated.current){if(room){roomPos.current=roomStep(roomPos.current,d,yaw.current,.05,room);setRoomPosition(roomPos.current);}else if(cart.current){const r=driveCart(pos.current,cartMotion.current,d,.05);pos.current=r.position;cartMotion.current=r.motion;setPosition(pos.current);}else{pos.current=step(pos.current,cameraInput(d,yaw.current),.05,sprint,false);setPosition(pos.current);}}}}>{driving?(({w:'↑',s:'↓',a:'↶',d:'↷'} as Record<string,string>)[d.key]||d.icon):d.icon}</button>)}</div><button disabled={driving||!!room||onBus||onAirRide} aria-pressed={sprint} onClick={()=>{fast.current=!sprint;setSprint(!sprint);}}>{sprint?'Running':'Walk / run'}</button><button aria-pressed={driving} disabled={!!room||onBus||onAirRide||(!driving&&!canBoard(position))} onClick={toggleCart}>{driving?'Exit campus cart':'Drive campus cart'}</button>{driving&&<button onClick={stop} className={css.brake}>Brake (Space)</button>}<button aria-label="Look left" onClick={()=>turnCamera(-Math.PI/4)}>↶ Look</button><button aria-label="Look right" onClick={()=>turnCamera(Math.PI/4)}>Look ↷</button><button disabled={!!room} aria-pressed={highView} onClick={()=>{overview.current=!highView;setHighView(!highView);}}>{highView?'Third person':'Overview camera'}</button><button onClick={()=>{leaveRoom();stop();leaveCart();setTour(cancelTour);pos.current={...spawn};setPosition(pos.current);viewport.current?.focus();}}>Return to plaza</button></div>}
   <section className={css.skylane} aria-label="Skylane air shuttle">
    <div className={css.skyArt}><span> ✈ </span><div><small>SKYLANE · AIR TRANSIT</small><h2>Hostel ↔ Class</h2></div></div>
    <div className={css.skyRoute}><span>▣ Hostel</span><span className={css.skyDash}>··· ✈ ···</span><span>▣ Academy</span></div>
    <div className={css.skyActions}><strong>{mode!=='3d'||room?'Open outdoor 3D':air.phase==='landed'?'Landed at '+airStops[air.stop].name:air.phase==='takeoff'?'Taking off':air.phase==='cruise'?'Flying to '+airStops[air.next].name:'Landing at '+airStops[air.next].name}</strong><span>{mode==='3d'&&!room?'Altitude '+Math.round(air.altitude)+' virtual units · '+Math.ceil(air.remaining)+'s':''}</span>{onAirRide?<button disabled={air.phase!=='landed'} onClick={leaveAir}>Disembark Skylane (G)</button>:<><button disabled={mode!=='3d'||!!room||driving||onBus||!canBoardAir(position,air)} onClick={boardAir}>Board Skylane (G)</button><button onClick={travelHostel}>Go to hostel pad</button></>}</div>
   </section>
   <section className={css.transit} aria-label="Campus shuttle">
    <div><small>DIVINEVERSE TRANSIT · SIMULATED BUS</small><h2>Ride the campus shuttle.</h2><p>Board only when the bus is stopped nearby. The actual moving bus carries you along the route; get off at a stop. Riding or fast travel cancels dispatch challenges.</p><div className={css.stopList}>{shuttleStops.map((s,i)=><span key={s.name} className={i===bus.stop&&bus.dwelling?css.currentStop:undefined}>{i+1} · {s.name}</span>)}</div></div>
    <div className={css.dispatchStats}><strong>{mode!=='3d'||room?'Enter outdoor 3D to see the shuttle':bus.dwelling?'Stopped at '+shuttleStops[bus.stop].name:'Next stop: '+shuttleStops[bus.next].name}</strong><span>{mode==='3d'&&!room?(bus.dwelling?'Departs in ':'Arrives in ')+Math.ceil(bus.remaining)+' virtual seconds':''}</span><span>{onBus?'You are riding the shuttle.':mode==='3d'&&!room?Math.round(Math.hypot(position.x-bus.x,position.z-bus.z))+' virtual units from bus.':'The route pauses outside 3D.'}</span>{onBus?<button disabled={!bus.dwelling} onClick={leaveBus}>Get off at this stop (B)</button>:<><button disabled={mode!=='3d'||!!room||driving||onAirRide||!canBoardShuttle(position,bus)} onClick={boardBus}>Board shuttle (B)</button><button onClick={goToShuttleStop}>Travel to south plaza stop</button></>}</div>
   </section>
   {room&&<section className={css.dispatch} aria-label="Indoor activity"><div><small>WALKABLE INTERIOR</small><h2>{rooms[room].title}</h2><p>{rooms[room].description} {room==='dance'?'Walk onto the floor and press E.':'Walk to the gold seat marker and press C to sit, or approach the screen and press E.'}</p>{room==='interview'&&<p><a href="/interview">Open AI interview practice · choose Voice Mock ↗</a></p>}{board&&<p aria-live="polite">{lessons[page].body} — {lessons[page].line}</p>}{room==='cinema'&&<p>Original silent animated systems lesson. No external video or copyrighted content.</p>}</div><div className={css.dispatchStats}><span>{isSeated?'Seated · ready to interact':nearFeature(roomPosition,room)?'Ready to interact':'Walk closer to interact'}</span>{room!=='dance'&&<><span>{isSeated?'Press C to stand':availableSeat?'Seat within reach':'Walk to a gold seat marker'}</span><button disabled={!isSeated&&!availableSeat} onClick={toggleSeat}>{isSeated?'Stand up (C)':'Sit down (C)'}</button></>}{board&&<button disabled={(!isSeated&&!nearFeature(roomPosition,room))||page===0} onClick={()=>{slide.current=lessonStep(page,-1);setPage(slide.current);}}>Previous board step</button>}<button onClick={roomAction} disabled={(!isSeated&&!nearFeature(roomPosition,room))||(board&&page===lessons.length-1)}>{board?'Next board step':room==='cinema'?(isPlaying?'Pause lesson':'Play lesson'):(isDancing?'Stop dance':'Dance')}</button><button onClick={leaveRoom}>Exit room to campus</button></div></section>}
   <div className={css.dispatch} aria-label="Campus dispatch challenge"><div><small>LIVE GAMEPLAY · CAMPUS DISPATCH</small><h2>Visit every checkpoint.</h2><p>Travel on foot or by cart. Follow the golden beacon; reaching the checkpoints advances the route. Fast travel or switching to 2D cancels the run.</p></div>
    {tour?.status==='active'?<div className={css.dispatchStats}><strong>{tour.next} / {tourStops.length} checkpoints</strong><span>{goal?.name} · {goal?Math.round(Math.hypot(position.x-goal.point.x,position.z-goal.point.z)):0} virtual units away</span><span>{tour.timed?'Time left '+formatDuration(tourLimit-tour.elapsed):'Elapsed '+formatDuration(tour.elapsed)} · {Math.round(tour.distance)} units travelled</span><progress aria-label="Dispatch checkpoints completed" value={tour.next} max={tourStops.length}/><button onClick={()=>setTour(cancelTour)}>End run</button></div>:<div className={css.dispatchStats}>{tour&&<p role="status">{tour.status==='complete'?'Dispatch complete! '+formatDuration(tour.elapsed)+' · '+Math.round(tour.distance)+' virtual units travelled.':tour.status==='expired'?'Time expired. Try the untimed tour.':'Run ended. Start again whenever you like.'}</p>}<button onClick={()=>beginTour(false)}>Start free-roam tour</button><button onClick={()=>beginTour(true)}>Start timed dispatch · 3 min</button></div>}
   </div>
  </section>
  <section className={css.district} aria-label="Campus landmarks">
    <div className={css.sectionHeader}><div><small>CHOOSE YOUR NEXT MISSION</small><h2>Five places to learn.</h2></div><p>All five buildings have walkable interiors. Quick entry is above the 3D view.</p></div>
    <div className={css.cards}>{landmarks.map((b,i)=><article key={b.id} className={css.card} style={{'--district-color':b.color} as React.CSSProperties}><div className={css.number}>{String(i+1).padStart(2,'0')} <span>{done.includes(b.id)?'✓ CLEARED':'100 XP'}</span></div><h3>{b.name}</h3><p>{b.detail}</p><button onClick={()=>travel(b.id)}>Travel to {b.name}</button><a href={b.href}>Open tool ↗</a></article>)}</div>
  </section>
  {mission&&<section ref={missionPanel} tabIndex={-1} className={css.mission} aria-label="Mentor mission" key={mission.id}><div className={css.sectionHeader}><div><small>{mission.mentor}</small><h2>{mission.name} mission</h2></div><button onClick={()=>{setActive(null);setChoice(null);setFeedback('');}}>Close mission</button></div>
    <p>{mission.challenge}</p><fieldset><legend>Choose your answer</legend>{mission.choices.map((option,i)=><label key={option}><input type="radio" name="mission-answer" checked={choice===i} onChange={()=>{setChoice(i);setFeedback('');}}/>{option}</label>)}</fieldset><button disabled={choice===null||!ready} onClick={submit}>Check answer</button> <a href={mission.href}>Continue to real practice ↗</a><p role="status">{feedback}</p>
  </section>}
  <section className={css.mission} aria-label="Actual learning evidence"><small>SEPARATE FROM GAME XP</small><h2>Your real learning evidence</h2><p>Campus XP is local knowledge-check progress, not a contest rating, coin, or hiring credential. Your actual internal judged submissions remain private.</p>
   {member?<button onClick={()=>void loadEvidence()} disabled={busy}>{busy?'Loading evidence…':'Load my judged evidence'}</button>:<a href="/signin">Sign in to view your judged evidence ↗</a>}
   {evidenceError&&<p role="alert">{evidenceError}</p>}
   {evidence&&<div className={css.evidence}><div><strong>{evidence.uniqueSolved}</strong>distinct solved</div><div><strong>{evidence.distinctProblems}</strong>distinct tried</div><div><strong>{evidence.attempts}</strong>judged attempts</div><p>Recent {evidence.days} days · internal judge · no automatic sharing. <a href="/training#skill-passport">Full Skill Passport →</a></p></div>}
   {storageError&&<p role="alert">Browser storage unavailable. Your game progress lasts only while this page is open.</p>}
   <p className={css.foot}>Game progress stays on this browser, separated by account where identified. No GPS, real-world tracking, public rankings, or multiplayer in this first district.</p>
  </section>
 </main>;
}
