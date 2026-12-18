const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {setTimeout:wait} = require('node:timers/promises');
const {io} = require('socket.io-client');
const jwt = require('jsonwebtoken');

async function checkSync(db,ids){
  const email=randomUUID()+'@example.invalid';
  const url='http://127.0.0.1:4000/api/auth/google';
  const sync=async(assertion)=>{
    const response=await fetch(url,{method:'POST',headers:{'content-type':'application/json','x-google-assertion':assertion},
      body:JSON.stringify({email:'unused@example.invalid'}),signal:AbortSignal.timeout(5000)});
    return {status:response.status,body:await response.json()};
  };
  const token=jwt.sign({email,name:'Fixture',purpose:'google-sync'},process.env.NEXTAUTH_SECRET,
    {expiresIn:60,issuer:'divinecode-web',audience:'divinecode-google-sync'});
  const first=await sync(token);
  assert.equal(first.status,200);
  ids.push(first.body.user.id);
  assert.equal(first.body.user.email,email);
  assert.equal((await sync(token)).body.user.id,first.body.user.id);
  const account=await db.user.findUniqueOrThrow({where:{email}});
  assert.equal(account.coins,0);
  assert.equal(account.starterPending,true);
  assert.ok([400,401].includes((await sync('')).status));
  console.log('PASS signed Google sync, repeat sign-in, private starter balance and missing assertion rejection');
}

async function checkQuestions(db,api){
  const questions=await api(null,'mcqs');
  assert.ok(questions.length&&questions.every(q=>!('correctIndex' in q)));
  const id=questions.find(q=>q.type==='logical').id;
  const choice={id,choice:0};
  await api(null,'mcqs/check',[choice,choice],400);
  const logic=await api(null,'mcqs/check',[choice]);
  assert.ok(Number.isInteger(logic.answers[id]));
  assert.equal(logic.score,Number(logic.answers[id]===0));
  const track=await db.interviewTrack.create({data:{slug:randomUUID(),type:'DSA',title:'Test track'}});
  try {
    const data={trackId:track.id,title:'Sample',prompt:'Sample',options:['One','Two'],correctIndices:[1],
      expectedAnswer:'Two is correct.',tags:[]};
    const q=await db.interviewQuestion.create({data});
    const privateQ=await db.interviewQuestion.create({data:{...data,isApproved:false}});
    const list=await api(null,'interview/questions');
    assert.ok(list.some(item=>item.id===q.id));
    assert.ok(list.every(item=>item.id!==privateQ.id&&!['correctIndex','correctIndices','expectedAnswer'].some(k=>k in item)));
    await api(null,'interview/questions/'+privateQ.id+'/check',{choice:1},404);
    const path='interview/questions/'+q.id+'/check';
    await api(null,path,{choice:9},400);
    assert.equal((await api(null,path,{choice:0})).correct,false);
    assert.deepEqual(await api(null,path,{choice:1}),{correct:true,correctIndices:[1],explanation:'Two is correct.'});
    console.log('PASS practice catalogs, grading, invalid selections and unpublished questions');
  } finally {
    await db.interviewQuestion.deleteMany({where:{trackId:track.id}});
    await db.interviewTrack.delete({where:{id:track.id}});
  }
}

function connected(socket){
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Socket did not connect')),6000);
    socket.once('connect',()=>{clearTimeout(timer);resolve();});
    socket.connect();
  });
}

async function checkRooms(db,a,b){
  const contest=await db.contest.create({data:{inviteCode:randomUUID(),title:'Message check',durationMinutes:15,
    startTime:new Date(),endTime:new Date(Date.now()+900000)}});
  const clients=[a,b].map(user=>io('http://127.0.0.1:4000',{
    auth:{token:user.token},autoConnect:false,transports:['websocket'],reconnection:false
  }));
  try {
    const contestId=contest.id;
    const team=await db.contestTeam.create({data:{contestId,name:'Sample team'}});
    await db.contestParticipant.create({data:{contestId,teamId:team.id,userId:a.id,displayName:'Member'}});
    const events=[[],[]];
    await Promise.all(clients.map(connected));
    clients.forEach((socket,i)=>{
      socket.on('teamMessage',m=>events[i].push(m));
      socket.on('lobbyMessage',m=>events[i].push(m));
      socket.emit('joinTeam',team.id);
      socket.emit('joinContest',contestId);
    });
    await wait(400);
    clients[0].emit('sendTeamMessage',{teamId:team.id,contestId,content:'Check'});
    clients[0].emit('sendLobbyMessage',{contestId,text:'Hello'});
    for(let i=0;i<50&&events[0].length<2;i++)await wait(100);
    await wait(200);
    assert.equal(events[0].length,2);
    assert.equal(events[1].length,0);
    const message=events[0].find(m=>m.content==='Check');
    assert.equal(message.sender.id,a.id);
    assert.equal('email' in message.sender,false);
    assert.equal(await db.teamMessage.count({where:{contestId}}),1);
    console.log('PASS one authenticated delivery per message and member-only team and lobby rooms');
  } finally {
    clients.forEach(s=>s.disconnect());
    await db.contest.delete({where:{id:contest.id}});
  }
}

// Called from member.cjs after its loopback and disposable database checks.
module.exports=async function review({db,api,ids,a,b}){
  await checkSync(db,ids);
  await checkQuestions(db,api);
  await checkRooms(db,a,b);
};
