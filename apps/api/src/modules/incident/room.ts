import {begin,decide,Run,scene} from './engine';

export type Room={scenario:number;players:string[];votes:Record<string,number>;run:Run;version:number;roundAt:number};
export const openRoom=(scenario:number,player:string):Room=>({
  scenario,players:[player],votes:{},run:begin(),version:1,roundAt:Date.now()
});
export const tally=(r:Room)=>scene(r.scenario,r.run.node)?.[2].map((_,i)=>
  Object.values(r.votes).filter(v=>v===i).length)||[];

export function publicRoom(r:Room,user:string){
  const counts=tally(r);
  return {scenario:r.scenario,version:r.version,run:r.run,players:r.players.length,seat:r.players.indexOf(user)+1,
    vote:r.votes[user]??null,counts,cast:Object.keys(r.votes).length,
    resolveIn:Math.max(0,Math.ceil((r.roundAt+45000-Date.now())/1000))};
}

export class RoomError extends Error{
  constructor(public status:number,message:string){super(message);}
}

export function apply(r:Room,user:string,action:string,turn?:number,choice?:number){
  const joined=r.players.includes(user);
  if(action==='join'){
    if(joined)return;
    if(r.players.length>=8)throw new RoomError(409,'All eight seats are taken.');
    r.players.push(user);
  }else{
    if(!joined)throw new RoomError(403,'Join with the invitation first.');
    if(action==='read')return;
    if(action==='leave'){
      r.players=r.players.filter(p=>p!==user);
      delete r.votes[user];
    }else{
      if(turn!==r.run.history.length||!scene(r.scenario,r.run.node))
        throw new RoomError(409,'The team moved on. Check the latest briefing.');
      if(!Number.isInteger(choice)||!scene(r.scenario,r.run.node)?.[2][choice])
        throw new RoomError(400,'Choose an available response.');
      if(action==='vote')r.votes[user]=choice;
      const counts=tally(r);
      const cast=Object.keys(r.votes).length;
      const majority=counts[choice]>=2 && counts[choice]*2>r.players.length;
      const lead=action==='resolve';
      if(lead && (r.players[0]!==user || cast<2 || counts[choice]!==Math.max(...counts)
        || (cast<r.players.length && Date.now()-r.roundAt<45000)))
        throw new RoomError(409,'Only the lead can settle a split vote using a leading option after everyone votes or 45 seconds.');
      if(majority||lead){
        r.run=decide(r.scenario,r.run,choice);
        r.votes={};
        r.roundAt=Date.now();
      }
    }
  }
  r.version++;
}
