import {landmarks,spawn,isWalkable,step,nearby,completeMission,readCompleted,xp,canBoard,cameraInput,cameraDistance} from './divineVerse';
test('all missions have reachable gates, safe routes and distinct IDs',()=>{
 expect(new Set(landmarks.map(x=>x.id)).size).toBe(landmarks.length);
 for(const b of landmarks){expect(isWalkable(b.gate)).toBe(true);expect(nearby(b.gate)?.id).toBe(b.id);expect(isWalkable(b)).toBe(false);expect(b.href).toMatch(/^\//);}
});
test('movement is normalized, bounded and rejects buildings and invalid coordinates',()=>{
 const p=step(spawn,{dx:1,dz:1},1);
 expect(Math.hypot(p.x-spawn.x,p.z-spawn.z)).toBeCloseTo(.35);
 expect(isWalkable({x:0,z:0})).toBe(false);
 expect(step({x:48,z:0},{dx:1,dz:0},.05)).toEqual({x:48,z:0});
 expect(step({x:-26,z:-16.1},{dx:0,dz:-1},.05)).toEqual({x:-26,z:-16.1});
 expect(step({x:NaN,z:0},{dx:1,dz:0},.05)).toEqual(spawn);
});
test('only correct known answers complete missions, replay cannot award twice',()=>{
 const m=landmarks[0];
 expect(completeMission([],m.id,0).correct).toBe(false);
 const a=completeMission([],m.id,m.answer);
 expect(a.correct).toBe(true);
 expect(xp(completeMission(a.completed,m.id,m.answer).completed)).toBe(100);
 expect(completeMission([],'invented',0).correct).toBe(false);
 expect(readCompleted('["academy","academy","bogus"]')).toEqual(['academy']);
 expect(readCompleted('invalid')).toEqual([]);
});

test('cart uses extra clearance, bounded speed and safe dismount positions',()=>{
 expect(canBoard(spawn)).toBe(true);
 expect(canBoard({x:0,z:6})).toBe(false);
 expect(canBoard({x:47,z:0})).toBe(false);
 const p=step(spawn,{dx:0,dz:1},.05,false,true);
 expect(p.z).toBeCloseTo(10.9);expect(isWalkable(p)).toBe(true);
 expect(step({x:0,z:7},{dx:0,dz:-1},.05,false,true)).toEqual({x:0,z:7});
 expect(step({x:46.7,z:0},{dx:1,dz:0},.05,false,true)).toEqual({x:46.7,z:0});
});
test('camera-relative movement rotates predictably and preserves normalized diagonals',()=>{
 const v=cameraInput({dx:0,dz:-1},Math.PI/2);expect(v.dx).toBeCloseTo(-1);expect(v.dz).toBeCloseTo(0);
 expect(Math.hypot(...Object.values(cameraInput({dx:1,dz:1},.43)))).toBeCloseTo(Math.SQRT2);
 expect(cameraDistance(spawn,0,6.5,3.8)).toBe(6.5);
 expect(cameraDistance({x:-26,z:-14},Math.PI,6.5,3.8)).toBeLessThan(6.5);
});
