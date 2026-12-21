jest.mock('../../prisma/client',()=>({prisma:{
  externalHandle:{findMany:jest.fn(),updateMany:jest.fn()},
  user:{findUnique:jest.fn(),update:jest.fn()}
}}));
jest.mock('../ai/aiService',()=>({}));
jest.mock('axios');
import axios from 'axios';
import {prisma} from '../../prisma/client';
import {syncUserRatings} from './profileSyncService';
import {changedHandle} from './handleUpdate';

let rows:any[];
const info = (value:object)=>({data:{status:'OK',result:[{handle:'test',...value}]}});
beforeEach(()=>{
  jest.resetAllMocks();
  rows=[{id:'a',platform:'CODEFORCES',handle:'test',rating:1700,updatedAt:new Date(0)}];
  (prisma.externalHandle.findMany as jest.Mock).mockImplementation(async()=>rows.map(r=>({...r})));
  (prisma.externalHandle.updateMany as jest.Mock).mockImplementation(async({where,data})=>{
    const row=rows.find(r=>r.id===where.id && r.handle===where.handle && r.updatedAt===where.updatedAt);
    if(!row)return {count:0};
    Object.assign(row,data);
    return {count:1};
  });
  (prisma.user.findUnique as jest.Mock).mockResolvedValue({globalRating:1585});
  jest.spyOn(console,'warn').mockImplementation(()=>{});
});
afterEach(()=>jest.restoreAllMocks());

test('combine actual numbers and leave contest ratings alone',async()=>{
  rows.push({id:'b',platform:'ATCODER',handle:'contestant'});
  (axios.get as jest.Mock).mockResolvedValueOnce(info({rating:1800,maxRating:1870}))
    .mockResolvedValueOnce({data:[{NewRating:1000},{NewRating:1200,IsRated:false}]});
  const sync=await syncUserRatings('member');
  expect(sync).toMatchObject({globalRating:1600,updated:['CODEFORCES','ATCODER'],unavailable:[]});
  expect(prisma.user.update).toHaveBeenCalledWith({where:{id:'member'},data:{globalRating:1600}});
});

test('partial outage keeps previous scores and identifies the stale platform',async()=>{
  rows.push({id:'b',platform:'LEETCODE',handle:'new'});
  (axios.get as jest.Mock).mockRejectedValue(new Error('unavailable'));
  (axios.post as jest.Mock).mockResolvedValue({data:{data:{matchedUser:{submitStatsGlobal:{acSubmissionNum:[{difficulty:'All',count:200}]}}}}});
  expect(await syncUserRatings('member')).toMatchObject({globalRating:1600,updated:['LEETCODE'],unavailable:['CODEFORCES']});
  expect(rows[0].lastSyncAt).toBeUndefined();
  expect(rows[1].rating).toBe(1500);
});

test('an invalid response never marks a profile as refreshed',async()=>{
  (axios.get as jest.Mock).mockResolvedValue(info({handle:'someone-else',rating:1000}));
  expect(await syncUserRatings('member')).toMatchObject({globalRating:1585,updated:[],unavailable:['CODEFORCES']});
  expect(prisma.externalHandle.updateMany).not.toHaveBeenCalled();
  expect(prisma.user.update).not.toHaveBeenCalled();
});

test('an unrated profile is not given a fabricated score',async()=>{
  (axios.get as jest.Mock).mockResolvedValue(info({}));
  await syncUserRatings('member');
  expect(rows[0]).toMatchObject({rating:null,maxRating:null,lastSyncAt:expect.any(Date)});
  expect(prisma.user.update).not.toHaveBeenCalled();
});

test('a pending request cannot restore stats or ownership after a handle change',async()=>{
  (axios.get as jest.Mock).mockImplementation(async()=>{
    Object.assign(rows[0],changedHandle('replacement'));
    return info({rating:1800});
  });
  expect(await syncUserRatings('member')).toMatchObject({updated:[],unavailable:['CODEFORCES']});
  expect(rows[0]).toMatchObject({handle:'replacement',status:'PENDING',rating:null,lastSyncAt:null,verifiedAt:null});
  expect(prisma.user.update).not.toHaveBeenCalled();
});
