import {airPose,airStops,airCycle,airExit,canBoardAir} from './verseAir';
import {isWalkable} from './divineVerse';
test('hostel to class aircraft takes off, crosses, lands and returns continuously',()=>{
 const phases=new Set<string>();let prev=airPose(0);
 for(let t=.02;t<=airCycle;t+=.02){const p=airPose(t);phases.add(p.phase);expect(p.altitude).toBeGreaterThanOrEqual(0);expect(p.altitude).toBeLessThanOrEqual(16);expect(Math.hypot(p.x-prev.x,p.z-prev.z,p.altitude-prev.altitude)).toBeLessThan(.2);if(p.phase==='landed')expect(isWalkable(p,2)).toBe(true);prev=p;}
 expect(Array.from(phases)).toEqual(['landed','takeoff','cruise','landing']);
 expect(airPose(19).stop).toBe(1);expect(airPose(airCycle)).toEqual(airPose(0));
});
test('boarding and exit only at a stopped pad, not in air or at remote position',()=>{
 const a=airPose(0);expect(canBoardAir(airStops[0].exit,a)).toBe(true);expect(canBoardAir({x:48,z:48},a)).toBe(false);expect(airExit(a)).toEqual(airStops[0].exit);
 expect(canBoardAir(airPose(8),airPose(8))).toBe(false);expect(airExit(airPose(8))).toBeNull();
 for(const s of airStops)expect(isWalkable(s.exit,2)).toBe(true);
});
