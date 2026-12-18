// Two local API processes must share the same isolated database, Redis and signing secret.
const {io}=require('socket.io-client');
const {PrismaClient}=require('@prisma/client');
const {randomUUID}=require('node:crypto');
const assert=require('node:assert/strict');
if(process.env.DIVINECODE_TEST_DATABASE!=='disposable' || !['localhost','127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname))throw Error('Use an isolated local stack');
const db=new PrismaClient();
const sockets=[],users=[],rooms=[];
const pause=ms=>new Promise(r=>setTimeout(r,ms));
function once(socket,event){
  return new Promise((resolve,reject)=>{
    const t=setTimeout(()=>reject(Error('Timeout '+event)),6500);
    socket.once(event,data=>{clearTimeout(t);resolve(data);});
  });
}
async function connect(port,token){
  const socket=io('http://127.0.0.1:'+port,{auth:{token},transports:['websocket'],reconnection:false,forceNew:true});
  sockets.push(socket);
  await once(socket,'connect');
  return socket;
}
async function test(){
  let track;
  async function auth(path,data){
    const r=await fetch('http://127.0.0.1:4000/api/v2/auth/'+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
    assert.ok(r.ok,path+' '+r.status);
    return r.json();
  }
  try {
    const tokens=[];
    for(let i=0;i<2;i++){
      const username='duel'+randomUUID().slice(0,8),password=randomUUID();
      const u=await auth('register',{username,password,email:username+'@example.test'});
      users.push(u.userId);
      tokens.push((await auth('login',{handle:username,password})).token);
    }
    track=await db.interviewTrack.create({data:{slug:randomUUID(),title:'Integration',type:'DSA',
      questions:{create:Array.from({length:7},(_,i)=>({title:'Question '+i,prompt:'Test '+i,options:['Yes','No'],correctIndex:0,correctIndices:[0],tags:[]}))}},include:{questions:true}});
    let a=await connect(4000,tokens[0]), b=await connect(4001,tokens[1]);
    const start=[once(a,'duel:state'),once(b,'duel:state')];
    a.emit('duel:join',{});b.emit('duel:join',{});
    const [initial,other]=await Promise.all(start);
    const roomId=initial.roomId;
    rooms.push(roomId);
    assert.equal(roomId,other.roomId);
    assert.equal(initial.question.correctIndex,undefined);
    assert.equal(initial.players.length,2);
    const away=once(b,'duel:connection');
    a.disconnect();await away;
    a=await connect(4001,tokens[0]);
    const resume=once(a,'duel:state');
    a.emit('duel:resume',{roomId});
    let state=await resume;
    assert.equal(state.question.id,initial.question.id);
    for(let i=0;i<7;i++){
      const next=once(b,'duel:state');
      const guess={roomId,questionId:state.question.id,answerIndex:0};
      a.emit('duel:answer',guess);
      a.emit('duel:answer',guess);
      state=await next;
      assert.equal(state.players.find(p=>p.id===a.id).score,(i+1)*100);
    }
    assert.equal(state.finished,true);
    for(let i=0;i<25;i++){if(await db.duelMatch.count({where:{roomId}}))break;await pause(100);}
    const match=await db.duelMatch.findUniqueOrThrow({where:{roomId},include:{players:true,ratingEvents:true}});
    assert.equal(match.players.length,2);
    assert.equal(match.ratingEvents.length,2);
    assert.equal((await db.user.findUnique({where:{id:users[0]}})).rating,1200);
    console.log('Two API processes, Redis match, reconnect on another node, duplicate answer and one Elo result passed');
    const host=await connect(4000,tokens[0]);
    const ready=once(host,'duel:customCreated');
    host.emit('duel:createCustom',{questionIds:track.questions.map(q=>q.id)});
    const code=(await ready).roomCode;
    const custom=once(host,'duel:state');
    b.emit('duel:joinCustom',{roomCode:code});
    const round=await custom;
    rooms.push(round.roomId);
    assert.equal(round.question.id,track.questions[0].id);
    console.log('Cross-node custom invite passed');
  }finally{
    sockets.forEach(s=>s.disconnect());
    if(rooms.length)await db.duelMatch.deleteMany({where:{roomId:{in:rooms}}});
    if(track){await db.interviewQuestion.deleteMany({where:{trackId:track.id}});await db.interviewTrack.delete({where:{id:track.id}});}
    if(users.length){await db.activityLog.deleteMany({where:{userId:{in:users}}});await db.user.deleteMany({where:{id:{in:users}}});}
  }
}
test().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>db.$disconnect());
