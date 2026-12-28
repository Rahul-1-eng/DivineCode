import {driveCart,parkedCart} from './verseDriving';
import {spawn,isWalkable} from './divineVerse';
test('accelerates gradually, coasts to stop, steers and reverses without strafing',()=>{
 let p={x:0,z:18},m=parkedCart(Math.PI);
 const tick=(dx:number,dz:number,n:number)=>{for(let i=0;i<n;i++){const r=driveCart(p,m,{dx,dz},.05);p=r.position;m=r.motion;}};
 tick(1,0,10);expect(p).toEqual({x:0,z:18});expect(m.speed).toBe(0);expect(m.heading).toBe(Math.PI);
 tick(0,-1,10);expect(m.speed).toBeCloseTo(5);expect(p.z).toBeLessThan(18);
 const x=p.x;tick(1,-1,8);expect(p.x).toBeGreaterThan(x);expect(m.heading).toBeLessThan(Math.PI);
 tick(0,0,30);expect(m.speed).toBe(0);
 const from={...p};tick(0,1,8);expect(m.speed).toBeLessThan(0);expect(p.z).toBeGreaterThan(from.z);
});
test('cart cannot enter fountain or buildings and blocked motion stops',()=>{
 let p={...spawn},m=parkedCart(Math.PI);
 for(let i=0;i<180;i++){const r=driveCart(p,m,{dx:0,dz:-1},.05);p=r.position;m=r.motion;expect(isWalkable(p,2)).toBe(true);}
 expect(m.speed).toBe(0);expect(p.z).toBeGreaterThanOrEqual(6.8);
 const blocked=driveCart({x:0,z:0},m,{dx:0,dz:-1},.05);expect(blocked.motion.speed).toBe(0);
});
