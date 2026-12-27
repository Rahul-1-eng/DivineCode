import {useEffect,useRef} from 'react';
import * as THREE from 'three';
import {landmarks,step,spawn,type Vec,type Input} from '../lib/divineVerse';

type Props={position:React.MutableRefObject<Vec>; input:React.MutableRefObject<Input>; fast:React.MutableRefObject<boolean>; night:React.MutableRefObject<boolean>; onPosition:(p:Vec)=>void;onFailure:()=>void;};
export default function VerseScene({position,input,fast,night,onPosition,onFailure}:Props){
 const host=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const el=host.current;if(!el)return;
  let renderer:THREE.WebGLRenderer;
  try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'low-power'});}catch{onFailure();return;}
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));el.appendChild(renderer.domElement);
  renderer.domElement.setAttribute('aria-label','3D campus scene');renderer.domElement.style.width='100%';renderer.domElement.style.height='100%';
  const scene=new THREE.Scene();const day=new THREE.Color('#a1c9dc'),dark=new THREE.Color('#15233c');
  scene.background=day.clone();scene.fog=new THREE.Fog(day,75,160);
  const camera=new THREE.PerspectiveCamera(55,1,.1,180);
  const ambient=new THREE.HemisphereLight('#d8f2ff','#496051',2.0);scene.add(ambient);
  const sun=new THREE.DirectionalLight('#ffe7bb',2.3);sun.position.set(-25,50,15);scene.add(sun);
  const materials=new Map<string,THREE.MeshStandardMaterial>();
  const geoms=new Set<THREE.BufferGeometry>();
  function material(color:string){let m=materials.get(color);if(!m){m=new THREE.MeshStandardMaterial({color,roughness:.82});materials.set(color,m);}return m;}
  const cube=new THREE.BoxGeometry(1,1,1);geoms.add(cube);
  function box(x:number,y:number,z:number,w:number,h:number,d:number,color:string,parent:THREE.Object3D=scene){
   const mesh=new THREE.Mesh(cube,material(color));mesh.position.set(x,y,z);mesh.scale.set(w,h,d);parent.add(mesh);return mesh;
  }
  function cylinder(x:number,y:number,z:number,r:number,h:number,color:string,segments=10){
   const g=new THREE.CylinderGeometry(r,r,h,segments);geoms.add(g);const mesh=new THREE.Mesh(g,material(color));mesh.position.set(x,y,z);scene.add(mesh);return mesh;
  }
  box(0,-.25,0,110,.5,110,'#527f65');
  box(0,.01,0,100,.08,10,'#464f5a');box(0,.02,0,10,.08,100,'#464f5a');
  box(0,.03,0,30,.09,30,'#c0c9bd');
  for(let i=-45;i<=45;i+=7){box(i,.08,0,2.8,.03,.16,'#e4dca8');box(0,.08,i,.16,.03,2.8,'#e4dca8');}
  cylinder(0,.2,0,5,.4,'#d8ddd2',32);cylinder(0,.48,0,3.8,.15,'#56adc4',32);
  cylinder(0,1.2,0,.5,1.6,'#e7e5dc');
  for(const b of landmarks){
   box(b.x,.2,b.z,b.w+3,.4,b.d+3,'#b7c2bd');
   box(b.x,b.h/2,b.z,b.w,b.h,b.d,'#d5e2dc');
   box(b.x,b.h+.25,b.z,b.w+.5,.5,b.d+.5,b.color);
   box(b.x,b.h/2,b.z,b.w+.12,.4,b.d+.12,b.color);
   const side=b.gate.z>b.z?1:-1;
   for(let floor=0;floor<Math.floor(b.h/2.5);floor++)for(let i=-Math.floor(b.w/3)+1;i<Math.floor(b.w/3);i++){
    const y=1.5+floor*2.5;
    if(floor===0&&Math.abs(i)<1)continue;
    box(b.x+i*1.65,y,b.z+b.d/2*side,1.05,1.35,.12,'#456982');
    box(b.x+i*1.65,y,b.z-b.d/2*side,1.05,1.35,.12,'#456982');
   }
   box(b.x,1.3,b.z+b.d/2*side,2.1,2.6,.18,'#26445d');
   box(b.x,3,b.z+(b.d/2+0.5)*side,4,.32,1.5,b.color);
   box(b.gate.x,.1,b.gate.z,4,.2,3,b.color);
   box(b.gate.x+1.5,1.4,b.gate.z,.42,2.7,.42,b.color);
   box(b.gate.x+1.5,2.9,b.gate.z,1.05,.4,1.05,b.color);
  }
  // Trees and lamps use deterministic original geometry, not external map assets.
  for(let i=0;i<22;i++){
   const x=(i%2===0?-1:1)*(12+((i*13)%32)),z=-44+((i*17)%88);
   if(landmarks.some(b=>Math.abs(b.x-x)<b.w/2+5&&Math.abs(b.z-z)<b.d/2+5)||Math.abs(x)<7||Math.abs(z)<7)continue;
   cylinder(x,1,z,.28,2,'#85614c');
   const g=new THREE.ConeGeometry(1.6,3.8,7);geoms.add(g);const tree=new THREE.Mesh(g,material('#2d654c'));tree.position.set(x,3,z);scene.add(tree);
  }
  for(let i=-40;i<=40;i+=16)for(const x of [-6,6]){cylinder(x,1.6,i,.12,3.2,'#3b5364');box(x,3.25,i,.75,.18,.3,'#fbdfa0');}
  const avatar=new THREE.Group();scene.add(avatar);
  const torso=box(0,1.35,0,.68,.85,.42,'#1f6b88',avatar);
  box(0,2.0,0,.47,.48,.43,'#dca578',avatar);box(0,2.28,0,.53,.15,.49,'#182840',avatar);
  const left=box(-.18,.5,0,.25,.82,.25,'#273745',avatar);
  const right=box(.18,.5,0,.25,.82,.25,'#273745',avatar);
  box(0,1.38,.25,.49,.62,.28,'#f4b957',avatar);
  const leftArm=box(-.48,1.25,0,.22,.7,.24,'#2884a2',avatar),rightArm=box(.48,1.25,0,.22,.7,.24,'#2884a2',avatar);
  let frame=0,last=performance.now(),report=0,disposed=false;
  const look=new THREE.Vector3(),target=new THREE.Vector3(),cam=new THREE.Vector3();
  function resize(){const w=el.clientWidth,h=el.clientHeight;if(!w||!h)return;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
  const observer=new ResizeObserver(resize);observer.observe(el);resize();
  function tick(now:number){
   if(disposed)return;frame=requestAnimationFrame(tick);
   const dt=Math.min((now-last)/1000,.05);last=now;
   if(document.hidden)return;
   const prev=position.current,p=step(prev,input.current,dt,fast.current);position.current=p;
   avatar.position.set(p.x,.05,p.z);
   const moving=Math.hypot(p.x-prev.x,p.z-prev.z)>.001;
   if(moving)avatar.rotation.y=Math.atan2(p.x-prev.x,p.z-prev.z);
   const stride=moving?Math.sin(now*.013)*.37:0;
   left.rotation.x=stride;right.rotation.x=-stride;leftArm.rotation.x=-stride;rightArm.rotation.x=stride;
   torso.position.y=1.35+(moving?Math.abs(stride)*.07:0);
   // Fixed compass orientation, smooth chase camera; controls remain predictable.
   target.set(p.x+10,16,p.z+20);
   if(camera.position.lengthSq()===0)camera.position.copy(target);else camera.position.lerp(target,1-Math.exp(-12*dt));
   look.set(p.x,1,p.z-5);camera.lookAt(look);
   scene.background=night.current?dark:day;
   (scene.fog as THREE.Fog).color.copy(night.current?dark:day);
   ambient.intensity=night.current ? .9 : 2;sun.intensity=night.current ? .6 : 2.3;
   renderer.render(scene,camera);
   if(now-report>100){report=now;onPosition({...p});}
  }
  frame=requestAnimationFrame(tick);
  const lost=(e:Event)=>{e.preventDefault();onFailure();};renderer.domElement.addEventListener('webglcontextlost',lost);
  return()=>{disposed=true;cancelAnimationFrame(frame);observer.disconnect();renderer.domElement.removeEventListener('webglcontextlost',lost);for(const g of Array.from(geoms))g.dispose();for(const m of Array.from(materials.values()))m.dispose();renderer.dispose();renderer.domElement.remove();};
 },[position,input,fast,night,onPosition,onFailure]);
 return <div ref={host} style={{height:'100%',width:'100%',overflow:'hidden'}}/>;
}
