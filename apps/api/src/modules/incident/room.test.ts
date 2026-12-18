import {apply,openRoom,publicRoom} from './room';

test('votes require membership and two distinct seats and cannot advance an old turn',()=>{
  const r=openRoom(0,'a');
  expect(()=>apply(r,'b','vote',0,1)).toThrow(/Join/);
  apply(r,'a','vote',0,1);
  apply(r,'a','vote',0,1);
  expect(r.run.history).toHaveLength(0);
  apply(r,'b','join');
  apply(r,'b','join');
  expect(publicRoom(r,'b')).toMatchObject({players:2,vote:null,counts:[0,1,0]});
  apply(r,'b','vote',0,1);
  expect(r.run.node).toBe('verify');
  expect(()=>apply(r,'a','vote',0,0)).toThrow(/moved on/);
  expect(publicRoom(r,'b')).toMatchObject({vote:null,counts:[0,0]});
});
test('a split can be settled by the lead with a leading choice only',()=>{
  const room=openRoom(0,'a');
  apply(room,'b','join');apply(room,'c','join');
  apply(room,'a','vote',0,0);apply(room,'b','vote',0,1);
  expect(()=>apply(room,'a','resolve',0,1)).toThrow(/lead/);
  room.roundAt-=50000;
  expect(()=>apply(room,'a','resolve',0,2)).toThrow(/lead/);
  expect(()=>apply(room,'b','resolve',0,1)).toThrow(/lead/);
  apply(room,'a','resolve',0,1);
  expect(room.run.node).toBe('verify');
  apply(room,'a','leave');
  expect(publicRoom(room,'b').seat).toBe(1);
});
test('rooms cap membership, keep identifiers private and do not expose votes by player',()=>{
  const r=openRoom(0,'private-user');
  for(let i=0;i<7;i++)apply(r,'p'+i,'join');
  expect(()=>apply(r,'x','join')).toThrow(/seats/);
  expect(JSON.stringify(publicRoom(r,'p1'))).not.toContain('private-user');
});
