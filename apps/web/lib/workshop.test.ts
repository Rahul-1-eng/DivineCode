import {exactWorkshopIds,workshopMatches,workshopMinutes,workshopPath,newWorkshopClock,validWorkshopClock,toggleWorkshopClock,workshopRemaining} from './workshop';
test('links carry only exact ordered public IDs and a supported duration',()=>{
  expect(workshopPath('2000A,2001B2',30)).toBe('/training?set=2000A,2001B2&workshop=30');
  for(const invalid of ['','2000A,2000A','2000A,foo','2000A,','0A','2000A&note=secret',Array.from({length:27},(_,i)=>i+1+'A').join(',')])expect(exactWorkshopIds(invalid)).toBeUndefined();
  expect(workshopMinutes(['30'])).toBeUndefined();expect(workshopMinutes('030')).toBeUndefined();expect(workshopMinutes('45')).toBe(45);
});
test('partially resolved, reordered or duplicated sets do not enable timed workshop',()=>{
  expect(workshopMatches('2000A,2001B',['2000A','2001B'])).toBe(true);
  expect(workshopMatches('2000A,2001B',['2000A'])).toBe(false);
  expect(workshopMatches('2000A,2001B',['2001B','2000A'])).toBe(false);
  expect(workshopMatches('2000A,2001B',['2000A','2000A'])).toBe(false);
});
test('timer is opt-in, pauses, resumes and expires using wall clock, never goes below zero',()=>{
  const initial=newWorkshopClock(15);
  const running=toggleWorkshopClock(initial,10000);
  expect(workshopRemaining(running,15000)).toBe(895);
  const paused=toggleWorkshopClock(running,15000);
  expect(workshopRemaining(paused,9000000)).toBe(895);
  const resumed=toggleWorkshopClock(paused,9000000);
  expect(workshopRemaining(resumed,10000000)).toBe(0);
  expect(toggleWorkshopClock(resumed,10000000)).toEqual({remaining:0,endsAt:null});
  expect(workshopRemaining(running,0)).toBe(900);
});
test('malformed timers are discarded and saved values cannot exceed duration',()=>{
  expect(validWorkshopClock({remaining:901,endsAt:null},15)).toBeUndefined();
  expect(validWorkshopClock({remaining:5,endsAt:'100'},15)).toBeUndefined();
  expect(validWorkshopClock({remaining:0,endsAt:100},15)).toBeUndefined();
  expect(validWorkshopClock({remaining:600,endsAt:null},15)).toEqual({remaining:600,endsAt:null});
});
