import {useEffect,useRef} from 'react';
import * as THREE from 'three';
import {airPose,airStops,type AirPose} from '../lib/verseAir';
import {driveCart,type CartMotion} from '../lib/verseDriving';
import {shuttlePose,shuttleStops,type ShuttlePose} from '../lib/verseTransit';
import {npcPaths,npcPose} from '../lib/divineTour';
import {landmarks,hostelBuilding,step,cameraInput,cameraDistance,type Vec,type Input} from '../lib/divineVerse';

type Props={airClock:React.MutableRefObject<number>;airRiding:React.MutableRefObject<boolean>;onAir:(p:AirPose)=>void;cartMotion:React.MutableRefObject<CartMotion>;onCartSpeed:(speed:number)=>void;transitClock:React.MutableRefObject<number>;riding:React.MutableRefObject<boolean>;onTransit:(p:ShuttlePose)=>void;position:React.MutableRefObject<Vec>; input:React.MutableRefObject<Input>; fast:React.MutableRefObject<boolean>; night:React.MutableRefObject<boolean>; cart:React.MutableRefObject<boolean>; yaw:React.MutableRefObject<number>; overview:React.MutableRefObject<boolean>; destination:React.MutableRefObject<Vec|null>; onPosition:(p:Vec)=>void;onFailure:()=>void;};
export default function VerseScene({airClock,airRiding,onAir,cartMotion,onCartSpeed,transitClock,riding,onTransit,position,input,fast,night,cart,yaw,overview,destination,onPosition,onFailure}:Props){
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
  const signTextures:THREE.Texture[]=[],signMaterials:THREE.Material[]=[];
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
  box(-25,.025,0,5,.08,32,'#586574');box(25,.025,0,5,.08,32,'#586574');
  for(const z of [-14,14])box(0,.025,z,50,.08,5,'#586574');
  box(0,.03,0,23,.09,23,'#c0c9bd');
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
   const doorZ=b.z+(b.d/2+.23)*side;
   box(b.x-1.16,1.4,doorZ,.17,2.8,.17,'#ffe49b');box(b.x+1.16,1.4,doorZ,.17,2.8,.17,'#ffe49b');box(b.x,2.8,doorZ,2.5,.16,.17,'#ffe49b');
   box(b.x,.08,b.z+(b.d/2+1.15)*side,3,.13,2.2,'#edc46e');
   box(b.x,3,b.z+(b.d/2+0.5)*side,4,.32,1.5,b.color);
   box(b.gate.x,.1,b.gate.z,4,.2,3,b.color);
   box(b.gate.x+1.5,1.4,b.gate.z,.42,2.7,.42,b.color);
   box(b.gate.x+1.5,2.9,b.gate.z,1.05,.4,1.05,b.color);
   const sign=document.createElement('canvas');sign.width=512;sign.height=128;
   const ctx=sign.getContext('2d');if(ctx){ctx.fillStyle='#102d3c';ctx.fillRect(0,0,512,128);ctx.fillStyle=b.color;ctx.fillRect(0,0,512,10);ctx.fillStyle='#f0fbff';ctx.font='bold 32px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(b.name,256,68,475);
    const tex=new THREE.CanvasTexture(sign);tex.colorSpace=THREE.SRGBColorSpace;signTextures.push(tex);
    const mat=new THREE.MeshBasicMaterial({map:tex});signMaterials.push(mat);
    const plane=new THREE.PlaneGeometry(6,1.5);geoms.add(plane);const label=new THREE.Mesh(plane,mat);label.position.set(b.x,4.1,b.z+(b.d/2+.06)*side);label.rotation.y=side===1?0:Math.PI;scene.add(label);
   }
  }
  // Hostel, original fictional landing pads and decorative passenger air shuttle.
  const hb=hostelBuilding;
  box(hb.x,.15,hb.z,hb.w+2,.3,hb.d+2,'#b5c6bc');box(hb.x,hb.h/2,hb.z,hb.w,hb.h,hb.d,'#d9d2c3');box(hb.x,hb.h+.2,hb.z,hb.w+.4,.4,hb.d+.4,'#f6bd75');
  for(let x=-5;x<=5;x+=2)for(let y=2;y<=6;y+=2)box(x,y,hb.z-hb.d/2-.07,1.3,1.2,.12,'#456982');box(0,1.2,hb.z-hb.d/2-.09,2.2,2.4,.18,'#2c5067');
  for(const pad of airStops){box(pad.point.x,.10,pad.point.z,9,.15,7,'#344e6b');box(pad.point.x,.2,pad.point.z,6.5,.08,.28,'#f4dfa1');box(pad.point.x,.2,pad.point.z,.28,.08,4.8,'#f4dfa1');for(const x of [-4,4])for(const z of [-3,3])box(pad.point.x+x,.25,pad.point.z+z,.4,.35,.4,'#75e5db');}
  const plane=new THREE.Group();scene.add(plane);
  box(0,1.13,0,1.8,1.3,4.7,'#e9edf1',plane);box(0,.58,0,1.75,.38,4.75,'#3f89b1',plane);
  box(0,1.67,1.25,1.55,.8,1.65,'#4d7f9d',plane);box(0,1.15,2.43,1.3,.65,.38,'#70cbd9',plane);
  box(0,1.09,-.35,7.2,.22,1.75,'#e1e5e8',plane);box(0,1.15,-2.1,3.5,.20,.8,'#61c8c6',plane);box(0,1.9,-2.0,.20,1.3,.8,'#4c9aaa',plane);
  for(const x of [-2.9,2.9]){box(x,1.22,-.2,.72,.52,1.45,'#385f7e',plane);box(x,1.72,-.2,2.0,.10,.14,'#273a4c',plane);}
  for(const x of [-.7,.7]){box(x,.34,0,.16,.65,2.6,'#374656',plane);box(x*.9,1.42,-.5,.08,.48,.7,'#4d7f9d',plane);}
  const airLabel=document.createElement('canvas');airLabel.width=512;airLabel.height=100;const ac=airLabel.getContext('2d');
  if(ac){ac.fillStyle='#25425f';ac.fillRect(0,0,512,100);ac.font='bold 40px sans-serif';ac.fillStyle='#c3f8ff';ac.textAlign='center';ac.textBaseline='middle';ac.fillText('SKYLANE',256,51);const tex=new THREE.CanvasTexture(airLabel);tex.colorSpace=THREE.SRGBColorSpace;signTextures.push(tex);const mat=new THREE.MeshBasicMaterial({map:tex});signMaterials.push(mat);const geo=new THREE.PlaneGeometry(2.8,.54);geoms.add(geo);for(const side of [-1,1]){const mesh=new THREE.Mesh(geo,mat);mesh.rotation.y=side*Math.PI/2;mesh.position.set(side*.91,1.65,-.14);plane.add(mesh);}}
  // Trees and lamps use deterministic original geometry, not external map assets.
  for(let i=0;i<22;i++){
   const x=(i%2===0?-1:1)*(12+((i*13)%32)),z=-44+((i*17)%88);
   if(landmarks.some(b=>Math.abs(b.x-x)<b.w/2+5&&Math.abs(b.z-z)<b.d/2+5)||Math.abs(x)<7||Math.abs(z)<7||Math.abs(Math.abs(x)-25)<4||Math.abs(Math.abs(z)-14)<4)continue;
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
  // Campus transit bus is a separate original vehicle following a fixed virtual route.
  const bus=new THREE.Group();scene.add(bus);
  box(0,.8,0,2.2,.95,4.7,'#195d87',bus);box(0,1.9,0,2.18,1.2,4.65,'#d8e8e7',bus);
  box(0,1.95,2.36,1.85,.82,.07,'#548aa4',bus);box(0,1.95,-2.36,1.85,.82,.07,'#548aa4',bus);
  for(const x of [-1.1,1.1])for(const z of [-1.4,0,1.4])box(x,2,z,.07,.8,1.1,'#315e77',bus);
  box(0,2.57,0,2.3,.17,4.8,'#87dfcb',bus);box(1.13,1.03,.8,.08,1.65,.78,'#263e55',bus);
  for(const x of [-.75,.75]){box(x,.83,2.37,.43,.25,.08,'#fff0ad',bus);box(x,.8,-2.37,.4,.23,.08,'#e57454',bus);}
  const transitSign=document.createElement('canvas');transitSign.width=512;transitSign.height=96;const transitCtx=transitSign.getContext('2d');
  if(transitCtx){transitCtx.fillStyle='#153b62';transitCtx.fillRect(0,0,512,96);transitCtx.fillStyle='#b9f8ee';transitCtx.font='bold 42px sans-serif';transitCtx.textAlign='center';transitCtx.textBaseline='middle';transitCtx.fillText('CAMPUS SHUTTLE',256,49,490);const tex=new THREE.CanvasTexture(transitSign);tex.colorSpace=THREE.SRGBColorSpace;signTextures.push(tex);const mat=new THREE.MeshBasicMaterial({map:tex});signMaterials.push(mat);const plane=new THREE.PlaneGeometry(1.95,.36);geoms.add(plane);for(const side of [-1,1]){const sign=new THREE.Mesh(plane,mat);sign.position.set(0,2.48,side*2.4);sign.rotation.y=side===1?0:Math.PI;bus.add(sign);}}
  const passenger=box(.45,2,.8,.45,.48,.36,'#e5b28f',bus);
  const busWheel=new THREE.CylinderGeometry(.48,.48,.26,14);geoms.add(busWheel);const busWheels:THREE.Group[]=[];
  for(const x of [-1.15,1.15])for(const z of [-1.55,1.55]){const pivot=new THREE.Group();pivot.position.set(x,.47,z);bus.add(pivot);const tire=new THREE.Mesh(busWheel,material('#283541'));tire.rotation.z=Math.PI/2;pivot.add(tire);busWheels.push(pivot);}
  for(const stop of shuttleStops){box(stop.exit.x+.85,.1,stop.exit.z,1.2,.2,1.2,'#49bcd2');box(stop.exit.x+.85,1.4,stop.exit.z,.18,2.8,.18,'#277d96');box(stop.exit.x+.85,2.9,stop.exit.z,1.2,.65,.2,'#7ce0db');}
  // Original compact electric campus cart. Its driver shares the avatar transform.
  const vehicle=new THREE.Group();scene.add(vehicle);vehicle.visible=false;
  box(0,.62,0,1.65,.38,2.6,'#0d6476',vehicle);
  box(0,1.03,.72,1.45,.42,1.05,'#1e8796',vehicle);
  box(0,1.2,-.36,1.45,.24,.65,'#293a41',vehicle);
  box(0,1.5,-.66,1.45,.65,.18,'#293a41',vehicle);
  for(const x of [-.72,.72])for(const z of [-.96,.96])box(x,1.65,z,.10,1.8,.10,'#d6e0dc',vehicle);
  box(0,2.5,0,1.92,.16,2.75,'#d3e9e3',vehicle);
  box(0,1.72,1.02,1.3,.65,.07,'#97c5d4',vehicle);
  box(-.34,1.48,-.25,.45,.55,.35,'#1f6b88',vehicle);box(-.34,1.95,-.22,.42,.43,.39,'#dca578',vehicle);box(-.34,2.17,-.22,.46,.14,.43,'#182840',vehicle);
  for(const x of [-.55,.55]){box(x,.88,1.3,.42,.23,.08,'#fff0b4',vehicle);box(x,.68,-1.32,.35,.18,.07,'#d35751',vehicle);}
  const wheelGeometry=new THREE.CylinderGeometry(.34,.34,.24,14);geoms.add(wheelGeometry);
  const wheels:THREE.Group[]=[];
  for(const x of [-.88,.88])for(const z of [-.87,.87]){const pivot=new THREE.Group();pivot.position.set(x,.38,z);vehicle.add(pivot);const tire=new THREE.Mesh(wheelGeometry,material('#24313b'));tire.rotation.z=Math.PI/2;pivot.add(tire);box(0,0,0,.26,.13,.13,'#879b9f',pivot);wheels.push(pivot);}
  // Animated fictional NPCs walk fixed virtual paths. They never represent real people.
  const pedestrians=npcPaths.map((path,i)=>{const person=new THREE.Group();scene.add(person);box(0,1.17,0,.58,.74,.35,['#c28a58','#8a7fcb','#4a9e82','#b46579'][i],person);box(0,1.75,0,.38,.43,.36,'#cd9d79',person);box(0,1.96,0,.44,.12,.40,'#263649',person);const left=box(-.15,.46,0,.21,.76,.22,'#253341',person),right=box(.15,.46,0,.21,.76,.22,'#253341',person);return {path,person,left,right};});
  const beacon=new THREE.Group();scene.add(beacon);const ringGeometry=new THREE.TorusGeometry(2.3,.13,8,42);geoms.add(ringGeometry);const ring=new THREE.Mesh(ringGeometry,material('#f9c873'));ring.rotation.x=-Math.PI/2;ring.position.y=.2;beacon.add(ring);box(0,1.75,0,.18,3.25,.18,'#f9c873',beacon);const diamond=box(0,3.5,0,.7,.7,.7,'#ffdc99',beacon);diamond.rotation.z=Math.PI/4;beacon.visible=false;
  let frame=0,last=performance.now(),report=0,disposed=false;
  const look=new THREE.Vector3(),target=new THREE.Vector3();
  function resize(){const w=el.clientWidth,h=el.clientHeight;if(!w||!h)return;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
  const observer=new ResizeObserver(resize);observer.observe(el);resize();
  function tick(now:number){
   if(disposed)return;frame=requestAnimationFrame(tick);
   const dt=Math.min((now-last)/1000,.05);last=now;
   if(document.hidden)return;
   airClock.current+=dt;const flight=airPose(airClock.current),isAir=airRiding.current;
   plane.position.set(flight.x,flight.altitude+.05,flight.z);plane.rotation.y=flight.heading;
   transitClock.current+=dt;const coach=shuttlePose(transitClock.current),isRiding=riding.current;
   bus.position.set(coach.x,.05,coach.z);bus.rotation.y=coach.heading;passenger.visible=isRiding;
   if(!coach.dwelling)for(const wheel of busWheels)wheel.rotation.x+=dt*10/.48;
   const prev=position.current,driving=cart.current;
   let p:Vec;
   if(isAir)p={x:flight.x,z:flight.z};else if(isRiding)p={x:coach.x,z:coach.z};
   else if(driving){const result=driveCart(prev,cartMotion.current,input.current,dt);p=result.position;cartMotion.current=result.motion;}
   else p=step(prev,cameraInput(input.current,yaw.current),dt,fast.current,false);
   position.current=p;const angle=driving?cartMotion.current.heading+Math.PI+yaw.current:yaw.current;
   avatar.position.set(p.x,.05,p.z);vehicle.position.set(p.x,.05,p.z);avatar.visible=!driving&&!isRiding&&!isAir;vehicle.visible=driving&&!isRiding&&!isAir;
   const moving=Math.hypot(p.x-prev.x,p.z-prev.z)>.001;
   if(moving&&!driving)avatar.rotation.y=Math.atan2(p.x-prev.x,p.z-prev.z);if(driving)vehicle.rotation.y=cartMotion.current.heading;
   if(driving&&moving)for(const wheel of wheels)wheel.rotation.x+=Math.sign(cartMotion.current.speed)*Math.hypot(p.x-prev.x,p.z-prev.z)/.34;
   const stride=moving?Math.sin(now*.013)*.37:0;
   left.rotation.x=stride;right.rotation.x=-stride;leftArm.rotation.x=-stride;rightArm.rotation.x=stride;
   torso.position.y=1.35+(moving?Math.abs(stride)*.07:0);
   // Third-person orbit, with a shortened camera arm near buildings. Overhead is optional.
   const distance=overview.current?23:isAir?13:isRiding?10:driving?8.5:6.5,height=overview.current?17:isAir?7:isRiding?5.6:driving?4.5:3.8;
   const arm=isAir?distance:cameraDistance(p,angle,distance,height);const elevation=isAir?flight.altitude:0;
   target.set(p.x+Math.sin(angle)*arm,elevation+1.5+(height-1.5)*arm/distance,p.z+Math.cos(angle)*arm);
   camera.position.copy(target);look.set(p.x,elevation+(driving?1.3:1.45),p.z);camera.lookAt(look);
   for(let i=0;i<pedestrians.length;i++){const n=pedestrians[i],pose=npcPose(n.path,now/1000+i*11);n.person.position.set(pose.x,.05,pose.z);n.person.rotation.y=pose.heading;n.left.rotation.x=Math.sin(now*.009+i)*.27;n.right.rotation.x=-n.left.rotation.x;}
   const goal=destination.current;beacon.visible=!!goal;if(goal){beacon.position.set(goal.x,0,goal.z);diamond.position.y=3.5+Math.sin(now*.004)*.22;diamond.rotation.y=now*.002;}
   scene.background=night.current?dark:day;
   (scene.fog as THREE.Fog).color.copy(night.current?dark:day);
   ambient.intensity=night.current ? .9 : 2;sun.intensity=night.current ? .6 : 2.3;
   renderer.render(scene,camera);
   if(now-report>100){report=now;onPosition({...p});onTransit(coach);onAir(flight);onCartSpeed(driving?cartMotion.current.speed:0);}
  }
  frame=requestAnimationFrame(tick);
  const lost=(e:Event)=>{e.preventDefault();onFailure();};renderer.domElement.addEventListener('webglcontextlost',lost);
  return()=>{disposed=true;cancelAnimationFrame(frame);observer.disconnect();renderer.domElement.removeEventListener('webglcontextlost',lost);for(const g of Array.from(geoms))g.dispose();for(const m of Array.from(materials.values()))m.dispose();for(const t of signTextures)t.dispose();for(const m of signMaterials)m.dispose();renderer.dispose();renderer.domElement.remove();};
 },[airClock,airRiding,onAir,cartMotion,onCartSpeed,transitClock,riding,onTransit,position,input,fast,night,cart,yaw,overview,destination,onPosition,onFailure]);
 return <div ref={host} style={{height:'100%',width:'100%',overflow:'hidden'}}/>;
}
