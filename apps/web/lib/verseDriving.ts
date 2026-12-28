import {isWalkable,type Vec,type Input} from './divineVerse';
export type CartMotion={heading:number;speed:number};
export const parkedCart=(heading=0):CartMotion=>({heading:Number.isFinite(heading)?heading:0,speed:0});
const cap=(n:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,n));
const approach=(from:number,to:number,amount:number)=>from<to?Math.min(from+amount,to):Math.max(from-amount,to);
/** Arcade-style kinematic cart motion. Units are purely virtual, not real driving measurements. */
export function driveCart(p:Vec,motion:CartMotion,input:Input,seconds:number):{position:Vec;motion:CartMotion}{
 if(!isWalkable(p,2)||!Number.isFinite(seconds)||seconds<=0||!Number.isFinite(input.dx)||!Number.isFinite(input.dz)||!Number.isFinite(motion.heading)||!Number.isFinite(motion.speed))return {position:p,motion:parkedCart(motion.heading)};
 const dt=cap(seconds,0,.05),throttle=cap(-input.dz,-1,1),steer=cap(input.dx,-1,1);
 const goal=throttle>0?14*throttle:throttle<0?5*throttle:0;
 const speed=approach(cap(motion.speed,-5,14),goal,(throttle===0?9:motion.speed*goal<0?17:10)*dt);
 // Steering depends on signed speed. Reverse reverses the turning direction; no pivoting in place.
 const heading=motion.heading-steer*cap(speed/6,-1,1)*1.8*dt;
 const next={x:p.x+Math.sin(heading)*speed*dt,z:p.z+Math.cos(heading)*speed*dt};
 if(!isWalkable(next,2))return {position:p,motion:parkedCart(motion.heading)};
 return {position:next,motion:{heading,speed:Math.abs(speed)<.02?0:speed}};
}
