import {useEffect,useRef} from 'react';
import * as THREE from 'three';
import {rooms,roomLessons,isBoardRoom,desks,roomSeats,roomStep,type RoomSeat,type RoomId} from '../lib/verseRooms';
import type {Vec,Input} from '../lib/divineVerse';
type Props={room:RoomId;position:React.MutableRefObject<Vec>;input:React.MutableRefObject<Input>;yaw:React.MutableRefObject<number>;slide:React.MutableRefObject<number>;playing:React.MutableRefObject<boolean>;dancing:React.MutableRefObject<boolean>;seated:React.MutableRefObject<RoomSeat|null>;onPosition:(p:Vec)=>void;onFailure:()=>void};
export default function VerseInterior({room,position,input,yaw,slide,playing,dancing,seated,onPosition,onFailure}:Props){
 const host=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const el=host.current;if(!el)return;let renderer:THREE.WebGLRenderer;
  try{renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'low-power'});}catch{onFailure();return;}
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));el.appendChild(renderer.domElement);renderer.domElement.style.cssText='width:100%;height:100%;display:block';renderer.domElement.setAttribute('aria-label','3D '+rooms[room].title);
  const scene=new THREE.Scene();scene.background=new THREE.Color('#142130');
  const camera=new THREE.PerspectiveCamera(58,1,.1,60);
  scene.add(new THREE.HemisphereLight('#e5fcff','#435367',2.1));const light=new THREE.DirectionalLight('#fff3d7',2.6);light.position.set(3,8,3);scene.add(light);
  const cube=new THREE.BoxGeometry(1,1,1),materials=new Map<string,THREE.MeshStandardMaterial>();
  function box(x:number,y:number,z:number,w:number,h:number,d:number,color:string,parent:THREE.Object3D=scene){let mat=materials.get(color);if(!mat){mat=new THREE.MeshStandardMaterial({color,roughness:.78});materials.set(color,mat);}const m=new THREE.Mesh(cube,mat);m.position.set(x,y,z);m.scale.set(w,h,d);parent.add(m);return m;}
  const accent=rooms[room].accent,lessons=roomLessons(room),board=isBoardRoom(room);
  box(0,-.17,0,15,.34,16,room==='cinema'?'#283149':'#96795d');box(0,2.35,-8,15,4.7,.35,'#c0d4db');
  box(-7.5,2.35,0,.35,4.7,16,'#93adb7');box(7.5,2.35,0,.35,4.7,16,'#93adb7');
  box(-4.25,2.35,8,6.5,4.7,.35,'#93adb7');box(4.25,2.35,8,6.5,4.7,.35,'#93adb7');
  box(0,4.48,7.9,2,.34,.5,accent);
  for(const x of [-5,5])for(const z of [-5,0,5]){box(x,4.15,z,2.8,.13,.45,'#f6f5d7');box(x,.08,z,3,.15,3,room==='dance'?'#504a70':'#8d775f');}
  if(board)for(const b of desks){box(b.x,.82,b.z,b.w,.18,b.d,'#d0ae80');for(const x of [-.9,.9])box(b.x+x,.36,b.z,.11,.72,.65,'#3b4655');}
  for(const s of roomSeats(room)){const {x,z}=s.position,color=room==='cinema'?'#a04c65':'#527e8d';box(x,.48,z,.8,.16,.75,color);box(x,.95,z+.33,.8,.82,.15,color);for(const dx of [-.29,.29])for(const dz of [-.24,.24])box(x+dx,.2,z+dz,.1,.4,.1,'#3b4655');box(s.approach.x,.09,s.approach.z,.56,.04,.56,'#d7b66d');}
  if(room==='dance'){for(let x=-3;x<=3;x++)for(let z=-3;z<=3;z++)box(x,.06,z,.96,.12,.96,(x+z)%2?'#645092':'#4a7095');box(0,1.7,-7.7,10,3,.14,'#a3c7d8');for(const x of [-6.5,6.5])box(x,1,-6,.7,2,.7,'#323950');}
  const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=512;const ctx=canvas.getContext('2d');const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;const screenMat=new THREE.MeshBasicMaterial({map:texture});const plane=new THREE.PlaneGeometry(10,5);const screen=new THREE.Mesh(plane,screenMat);screen.position.set(0,2.6,-7.67);scene.add(screen);
  const avatar=new THREE.Group();scene.add(avatar);box(0,1.25,0,.54,.72,.36,'#267c91',avatar);box(0,1.85,0,.42,.45,.4,'#dca578',avatar);box(0,2.09,0,.48,.12,.45,'#182840',avatar);
  const a=box(-.4,1.15,0,.2,.65,.22,'#328ba7',avatar),b=box(.4,1.15,0,.2,.65,.22,'#328ba7',avatar),l=box(-.16,.46,0,.22,.8,.24,'#273745',avatar),r=box(.16,.46,0,.22,.8,.24,'#273745',avatar);
  const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let frame=0,last=performance.now(),report=0,film=0,drawn='',disposed=false;
  function draw(){if(!ctx)return;const stage=Math.min(3,Math.floor(film/3));const key=room+':'+slide.current+':'+stage+':'+playing.current+':'+dancing.current;if(key===drawn)return;drawn=key;
   ctx.fillStyle=board?'#163b37':'#182842';ctx.fillRect(0,0,1024,512);ctx.fillStyle=accent;ctx.fillRect(0,0,1024,12);ctx.font='bold 42px sans-serif';ctx.textAlign='center';ctx.fillText(board?lessons[slide.current].title:room==='cinema'?'FROM REQUEST TO WORKER':'DIVINEVERSE DANCE STUDIO',512,84);
   ctx.fillStyle='#f0fbff';ctx.font='32px sans-serif';
   if(board){const lesson=lessons[slide.current];ctx.fillText(lesson.body,512,220,950);ctx.fillText(lesson.line,512,330,950);ctx.font='24px sans-serif';ctx.fillText('BLACKBOARD · '+(slide.current+1)+' / '+lessons.length,512,450);}
   else if(room==='cinema'){const steps=['REQUEST','QUEUE','WORKER','RESULT'];steps.forEach((s,i)=>{ctx.fillStyle=i<=stage?'#557aa0':'#33445a';ctx.fillRect(42+i*245,180,205,105);ctx.fillStyle='#fff';ctx.font='bold 28px sans-serif';ctx.fillText(s,144+i*245,240);if(i<3){ctx.fillStyle=accent;ctx.fillText('→',267+i*245,240);}});ctx.fillStyle='#e7f5ff';ctx.font='26px sans-serif';ctx.fillText(['Accept a request quickly','Persist a durable job','Process independently','Return the result'][stage],512,395);ctx.fillText(playing.current?'Playing original silent lesson':'Paused · press Play',512,455);}
   else{ctx.fillText('An original dance emote',512,215);ctx.fillText(dancing.current?'DANCING':'ENTER THE DANCE FLOOR',512,330);}
   texture.needsUpdate=true;
  }
  function resize(){if(!el.clientWidth||!el.clientHeight)return;renderer.setSize(el.clientWidth,el.clientHeight,false);camera.aspect=el.clientWidth/el.clientHeight;camera.updateProjectionMatrix();}
  const observer=new ResizeObserver(resize);observer.observe(el);resize();
  function tick(now:number){if(disposed)return;frame=requestAnimationFrame(tick);const dt=Math.min(.05,(now-last)/1000);last=now;if(document.hidden)return;
   const prev=position.current,sitting=seated.current,p=sitting?sitting.position:roomStep(prev,input.current,yaw.current,dt,room);position.current=p;
   const moving=!sitting&&Math.hypot(p.x-prev.x,p.z-prev.z)>.001,dance=room==='dance'&&dancing.current&&!moving&&!reduce;avatar.position.set(p.x,0,p.z);
   if(moving)avatar.rotation.y=Math.atan2(p.x-prev.x,p.z-prev.z);if(dance)avatar.rotation.y+=dt*1.3;
   const stride=moving?Math.sin(now*.013)*.36:0;l.rotation.x=stride;r.rotation.x=-stride;a.rotation.x=-stride;b.rotation.x=stride;a.rotation.z=dance?Math.sin(now*.008)*.8+.7:0;b.rotation.z=dance?-Math.cos(now*.008)*.8-.7:0;avatar.position.y=sitting?-.56:dance?Math.abs(Math.sin(now*.008))*.18:0;
   if(sitting){avatar.rotation.y=Math.PI;l.position.set(-.16,1.15,.27);r.position.set(.16,1.15,.27);l.rotation.x=r.rotation.x=Math.PI/2;a.rotation.x=b.rotation.x=-.55;}else{l.position.set(-.16,.46,0);r.position.set(.16,.46,0);}
   if(room==='cinema'&&playing.current)film=(film+dt)%12;draw();
   const angle=yaw.current,dist=sitting?2.8:4.3;camera.position.set(THREE.MathUtils.clamp(p.x+Math.sin(angle)*dist,-7,7),sitting?2.35:3.5,THREE.MathUtils.clamp(p.z+Math.cos(angle)*dist,-7.4,7.75));camera.lookAt(p.x,sitting?1.1:1.55,p.z);renderer.render(scene,camera);
   if(now-report>100){report=now;onPosition({...p});}
  }
  frame=requestAnimationFrame(tick);const lost=(e:Event)=>{e.preventDefault();onFailure();};renderer.domElement.addEventListener('webglcontextlost',lost);
  return()=>{disposed=true;cancelAnimationFrame(frame);observer.disconnect();renderer.domElement.removeEventListener('webglcontextlost',lost);cube.dispose();plane.dispose();texture.dispose();screenMat.dispose();materials.forEach(m=>m.dispose());renderer.dispose();renderer.domElement.remove();};
 },[room,position,input,yaw,slide,playing,dancing,seated,onPosition,onFailure]);
 return <div ref={host} style={{width:'100%',height:'100%',overflow:'hidden'}}/>;
}
