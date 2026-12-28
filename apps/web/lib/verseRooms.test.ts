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

import {doorwayRoom,roomsAt,roomLessons,isBoardRoom} from './verseRooms';
import {landmarks,isWalkable} from './divineVerse';
test('each building has an accessible doorway and an interior, not triggered by its gate',()=>{
 for(const b of landmarks){
  expect(roomsAt(b.id).length).toBeGreaterThan(0);
  expect(doorwayRoom(b.gate)).toBeUndefined();
  const p={x:b.x,z:b.z+Math.sign(b.gate.z-b.z)*(b.d/2+1)};
  expect(isWalkable(p)).toBe(true);
  expect(doorwayRoom(p)).toBe(roomsAt(b.id)[0]);
 }
});
test('all board rooms have separate four-step lessons',()=>{
 for(const id of ['classroom','arena','interview','career'] as const){expect(isBoardRoom(id)).toBe(true);expect(roomLessons(id)).toHaveLength(4);}
 expect(roomLessons('arena')[0].title).not.toBe(roomLessons('classroom')[0].title);
});

import {roomSeats,nearbySeat,seatExit} from './verseRooms';
test('seats are reached on foot from walkable markers and stand safely',()=>{
 for(const room of ['classroom','cinema','arena','interview','career'] as const){
  expect(roomSeats(room)).toHaveLength(6);
  expect(nearbySeat(roomSpawn,room)).toBeUndefined();
  for(const s of roomSeats(room)){
   expect(roomWalkable(s.approach,room)).toBe(true);
   expect(roomWalkable(s.position,room)).toBe(false);
   expect(nearbySeat(s.approach,room)?.id).toBe(s.id);
   expect(seatExit(s,room)).toEqual(s.approach);
  }
 }
 expect(roomSeats('dance')).toEqual([]);
});
