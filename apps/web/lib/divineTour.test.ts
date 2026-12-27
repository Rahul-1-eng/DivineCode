import {startTour,moveTour,clockTour,cancelTour,tourStops,tourLimit,npcPaths,npcPose,formatDuration} from './divineTour';
import {isWalkable,spawn} from './divineVerse';
test('dispatch has reachable virtual stops and a checkpoint requires physical proximity',()=>{
 expect(tourStops.every(s=>isWalkable(s.point))).toBe(true);
 const t=startTour(100,false);expect(moveTour(t,spawn,200).next).toBe(0);
 const first=moveTour(t,{x:0,z:15},200);expect(first.next).toBe(1);expect(first.distance).toBe(5);
 expect(moveTour(first,tourStops[1].point,300).status).toBe('cancelled');
 expect(moveTour(first,{x:0,z:NaN},400).next).toBe(1);
 expect(cancelTour(first)?.status).toBe('cancelled');
});
test('dispatch only expires when timed and uses monotonic elapsed time',()=>{
 const t=startTour(1000,true);expect(clockTour(t,1000+tourLimit).status).toBe('expired');
 expect(clockTour(startTour(1000,false),1000+tourLimit).status).toBe('active');
 expect(clockTour(clockTour(t,6000),3000).elapsed).toBe(5000);expect(formatDuration(121000)).toBe('2:01');
});
test('pedestrian poses are deterministic, move over time and stay on walkable virtual paths',()=>{
 for(const p of npcPaths){expect(npcPose(p,0)).toEqual(npcPose(p,0));expect(npcPose(p,1)).not.toEqual(npcPose(p,0));for(let i=0;i<1000;i++)expect(isWalkable(npcPose(p,i*.1))).toBe(true);}
});

test('entire seven-checkpoint route can be completed by connected walkable travel',()=>{
 let t=startTour(0,true),p={...spawn},now=0;
 const route=[{x:0,z:15},{x:-26,z:15},tourStops[1].point,{x:-26,z:-14},tourStops[2].point,{x:0,z:-14},tourStops[3].point,{x:0,z:-14},{x:25,z:-14},tourStops[4].point,tourStops[5].point,{x:0,z:14},tourStops[6].point];
 for(const end of route){const dx=end.x-p.x,dz=end.z-p.z,steps=Math.ceil(Math.hypot(dx,dz));const start=p;for(let i=1;i<=steps;i++){p={x:start.x+dx*i/steps,z:start.z+dz*i/steps};expect(isWalkable(p)).toBe(true);now+=150;t=moveTour(t,p,now);}}
 expect(t.status).toBe('complete');expect(t.next).toBe(tourStops.length);expect(t.distance).toBeGreaterThan(150);expect(t.elapsed).toBeLessThan(tourLimit);expect(moveTour(t,spawn,now+1000)).toEqual(t);
});
