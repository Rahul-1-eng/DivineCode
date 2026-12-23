import {createServer} from 'node:http';
import {Server} from 'socket.io';
import {io as clientIo,Socket} from 'socket.io-client';
import {revokeContestChat,setupContestSockets} from './contestSocketService';
import {socketAccount} from '../auth/socketIdentity';
import {prisma} from '../../prisma/client';
import {getSharedRedisConnection} from '../../queues/redis';

jest.mock('../auth/socketIdentity',()=>({socketAccount:jest.fn()}));
jest.mock('../../prisma/client',()=>({prisma:{contestParticipant:{findFirst:jest.fn()},teamMessage:{create:jest.fn(),findMany:jest.fn()}}}));
jest.mock('../../queues/redis',()=>({getSharedRedisConnection:jest.fn()}));

const people:Record<string,any>={a:{id:'a',username:'Alice',name:'Alice',email:'private-a@example.test'},b:{id:'b',username:'Bob',name:'Bob',email:'private-b@example.test'},x:{id:'x',username:'Outsider',name:'Outsider'}};
const membership=[{userId:'a',contestId:'c',teamId:'ta',isOfficial:true},{userId:'b',contestId:'c',teamId:'tb',isOfficial:true},{userId:'x',contestId:'c',teamId:'ta',isOfficial:false}];
let server:Server,address:string,clients:Socket[],history:any[],counts:Map<string,number>;
beforeEach(async()=>{
  clients=[];history=[];counts=new Map();
  jest.mocked(socketAccount).mockImplementation(async socket=>people[socket.handshake.auth.token]||null);
  (prisma.contestParticipant.findFirst as jest.Mock).mockImplementation(async ({where}:any)=>membership.find(m=>Object.entries(where).every(([k,v])=>(m as any)[k]===v)) as any);
  (prisma.teamMessage.create as jest.Mock).mockImplementation(async ({data}:any)=>{
    const saved={...data,id:'m'+history.length,sender:{id:data.senderId,username:people[data.senderId].username,name:people[data.senderId].name},createdAt:new Date()};
    history.push(saved);return saved as any;
  });
  (prisma.teamMessage.findMany as jest.Mock).mockImplementation(async ({where,take}:any)=>history.filter(m=>m.teamId===where.teamId&&m.contestId===where.contestId).slice(-take).reverse());
  jest.mocked(getSharedRedisConnection).mockReturnValue({status:'ready',eval:async(_s:unknown,_n:unknown,key:string)=>{let count=(counts.get(key)||0)+1;counts.set(key,count);return count;}} as any);
  const http=createServer();server=new Server(http);setupContestSockets(server);
  await new Promise<void>(resolve=>http.listen(0,'127.0.0.1',resolve));
  address='http://127.0.0.1:'+(http.address() as any).port;
});
afterEach(async()=>{clients.forEach(s=>s.disconnect());await new Promise<void>(resolve=>server.close(()=>resolve()));jest.clearAllMocks();});
async function connect(token:string) {
  const client=clientIo(address,{auth:{token},autoConnect:false,transports:['websocket'],reconnection:false});
  clients.push(client);
  await new Promise<void>((resolve,reject)=>{client.once('connect',resolve);client.once('connect_error',reject);client.connect();});
  return client;
}
function ack(socket:Socket,event:string,payload:unknown):Promise<any> {return new Promise((resolve,reject)=>socket.timeout(1500).emit(event,payload,(err:any,result:any)=>err?reject(err):resolve(result)));}
function event(socket:Socket,name:string):Promise<any> {return new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('No '+name)),1000);socket.once(name,data=>{clearTimeout(timer);resolve(data);});});}
const pause=()=>new Promise(resolve=>setTimeout(resolve,50));

test('modern contest chat and legacy problem chat share exactly one global message stream',async()=>{
  const a=await connect('a'),b=await connect('b'),x=await connect('x');
  expect(await ack(a,'joinContest','c')).toEqual({ok:true});
  expect(await ack(b,'joinContest','c')).toEqual({ok:true});
  expect(await ack(b,'joinTeam','contest_global_c')).toEqual({ok:true});
  expect((await ack(x,'joinContest','c')).ok).toBe(false);
  const noDelivery=jest.fn();x.on('lobbyMessage',noDelivery);
  const aGlobal=event(a,'lobbyMessage'),bGlobal=event(b,'lobbyMessage'),legacy=event(b,'teamMessage');
  expect((await ack(a,'sendLobbyMessage',{contestId:'c',text:'  hello  ',sender:'forged'})).ok).toBe(true);
  const [first,second,old]=await Promise.all([aGlobal,bGlobal,legacy]);
  expect(first).toMatchObject({contestId:'c',teamId:null,sender:'Alice',text:'hello',senderId:'a'});
  expect(second.id).toBe(first.id);expect(old.id).toBe(first.id);expect(old.sender).toMatchObject({username:'Alice'});
  expect(old.sender.email).toBeUndefined();
  const reply=event(a,'lobbyMessage');
  expect((await ack(b,'sendTeamMessage',{contestId:'c',teamId:'',content:'cross-page reply'})).ok).toBe(true);
  expect(await reply).toMatchObject({sender:'Bob',text:'cross-page reply'});
  await pause();expect(noDelivery).not.toHaveBeenCalled();expect(history).toEqual([]);
});

test('team history and sends are authorized and reconnect retrieves only bounded team messages',async()=>{
  const a=await connect('a'),b=await connect('b');
  expect(await ack(a,'joinTeam','ta')).toEqual({ok:true,history:[]});
  expect((await ack(b,'joinTeam','ta')).ok).toBe(false);
  expect((await ack(b,'sendTeamMessage',{contestId:'c',teamId:'ta',content:'intrusion'})).ok).toBe(false);
  const noDelivery=jest.fn();b.on('teamMessage',noDelivery);
  const delivered=event(a,'teamMessage');
  expect((await ack(a,'sendTeamMessage',{contestId:'c',teamId:'ta',content:'private update',senderId:'b'})).ok).toBe(true);
  expect(await delivered).toMatchObject({senderId:'a',teamId:'ta',content:'private update'});
  expect((await ack(a,'sendTeamMessage',{contestId:'other',teamId:'ta',content:'wrong room'})).ok).toBe(false);
  await pause();expect(noDelivery).not.toHaveBeenCalled();
  a.disconnect();const reconnect=await connect('a');
  expect(await ack(reconnect,'joinTeam','ta')).toMatchObject({ok:true,history:[{content:'private update'}]});
  expect(prisma.teamMessage.findMany).toHaveBeenLastCalledWith(expect.objectContaining({take:50,where:{contestId:'c',teamId:'ta'}}));
});

test('rejects malformed sends and applies one Redis quota across sockets',async()=>{
  const a=await connect('a'),second=await connect('a');
  await ack(a,'joinContest','c');await ack(second,'joinContest','c');
  expect((await ack(a,'sendLobbyMessage',{contestId:'c',text:'x'.repeat(2001)})).ok).toBe(false);
  expect(counts.size).toBe(0);
  for(let i=0;i<10;i++)expect((await ack(i%2?a:second,'sendLobbyMessage',{contestId:'c',text:'test'})).ok).toBe(true);
  expect(await ack(second,'sendLobbyMessage',{contestId:'c',text:'too much'})).toMatchObject({ok:false,error:expect.stringContaining('Too many')});
});

test('membership eviction removes existing sockets from all affected receiving rooms',async()=>{
  const a=await connect('a'),b=await connect('b');
  await ack(a,'joinContest','c');await ack(a,'joinTeam','ta');await ack(b,'joinContest','c');
  const revoked=event(a,'contestChatRevoked'),received=jest.fn();
  a.on('lobbyMessage',received);
  revokeContestChat(server,'a','c','ta');
  expect(await revoked).toMatchObject({contestId:'c'});
  expect((await ack(b,'sendLobbyMessage',{contestId:'c',text:'after removal'})).ok).toBe(true);
  await pause();expect(received).not.toHaveBeenCalled();
});
