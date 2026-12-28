import {shuttlePose,shuttleCycle,shuttleStops,canBoardShuttle,shuttleExit} from './verseTransit';
import {isWalkable,spawn} from './divineVerse';
test('shuttle follows safe continuous route and stops in order',()=>{
 const visited=new Set<number>();let prev=shuttlePose(0);
 for(let t=.02;t<=shuttleCycle;t+=.02){
  const p=shuttlePose(t);expect(isWalkable(p,2.4)).toBe(true);
  expect(Math.hypot(p.x-prev.x,p.z-prev.z)).toBeLessThanOrEqual(.201);
  if(p.dwelling)visited.add(p.stop);prev=p;
 }
 expect(Array.from(visited)).toEqual([0,1,2,3,4,5]);
 expect(shuttlePose(shuttleCycle)).toEqual(shuttlePose(0));
});
test('board only beside stopped bus and exit only at safe stops',()=>{
 const p=shuttlePose(0);expect(canBoardShuttle(spawn,p)).toBe(true);expect(canBoardShuttle({x:45,z:45},p)).toBe(false);
 const moving=shuttlePose(6);expect(canBoardShuttle(moving,moving)).toBe(false);expect(shuttleExit(moving)).toBeNull();
 for(const s of shuttleStops)expect(isWalkable(s.exit)).toBe(true);
 expect(shuttleExit(p)).toEqual(spawn);
});
