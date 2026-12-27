import {landmarks,spawn,isWalkable,step,nearby,completeMission,readCompleted,xp} from './divineVerse';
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
