import {roomStep,roomSpawn,roomWalkable,nearFeature,lessonStep,rooms} from './verseRooms';
describe('walkable interiors',()=>{
 it('walks from door to classroom board through centre aisle',()=>{
  let p={...roomSpawn};for(let i=0;i<65;i++)p=roomStep(p,{dx:0,dz:-1},0,.05,'classroom');
  expect(nearFeature(p,'classroom')).toBe(true);expect(roomWalkable(p,'classroom')).toBe(true);
 });
 it('blocks desks and walls',()=>{
  expect(roomWalkable({x:2.8,z:2},'classroom')).toBe(false);
  let p={x:0,z:0};for(let i=0;i<100;i++)p=roomStep(p,{dx:1,dz:0},0,.05,'cinema');
  expect(roomWalkable(p,'cinema')).toBe(true);expect(p.x).toBeLessThanOrEqual(6.8);
 });
 it('allows free dance floor movement and bounds lessons',()=>{
  expect(nearFeature({x:0,z:0},'dance')).toBe(true);
  expect(nearFeature(roomSpawn,'dance')).toBe(false);
  expect(lessonStep(3,1)).toBe(3);expect(lessonStep(0,-1)).toBe(0);
  expect(rooms.cinema.place).toBe('studio');
 });
});
