import type {RoomId} from './verseRooms';
export type VoiceCommand={kind:'move';dx:number;dz:number}|{kind:'room';id:RoomId}|{kind:'look';delta:number}|{kind:'action'|'exit'|'stop'|'cart'|'plaza'|'night'|'day'|'boardBus'|'leaveBus'|'boardAir'|'leaveAir'|'sit'|'stand'};
const entries:Record<string,VoiceCommand>={
 'move forward':{kind:'move',dx:0,dz:-1},'walk forward':{kind:'move',dx:0,dz:-1},
 'move backward':{kind:'move',dx:0,dz:1},'move left':{kind:'move',dx:-1,dz:0},'move right':{kind:'move',dx:1,dz:0},
 'look left':{kind:'look',delta:-Math.PI/4},'look right':{kind:'look',delta:Math.PI/4},
 'enter classroom':{kind:'room',id:'classroom'},'enter cinema':{kind:'room',id:'cinema'},
 'enter dance studio':{kind:'room',id:'dance'},'enter contest room':{kind:'room',id:'arena'},
 'enter interview room':{kind:'room',id:'interview'},'enter career room':{kind:'room',id:'career'},
 'board skylane':{kind:'boardAir'},'leave skylane':{kind:'leaveAir'|'sit'|'stand'},'board shuttle':{kind:'boardBus'},'get off shuttle':{kind:'leaveBus'},'sit down':{kind:'sit'},'stand up':{kind:'stand'},'interact':{kind:'action'},'exit room':{kind:'exit'},'brake':{kind:'stop'},'stop':{kind:'stop'},'toggle cart':{kind:'cart'},
 'return to plaza':{kind:'plaza'},'night mode':{kind:'night'},'day mode':{kind:'day'}
};
export function parseVerseCommand(text:string):VoiceCommand|null{
 if(typeof text!=='string'||text.length>100)return null;
 const key=text.toLowerCase().trim().replace(/[.!?]+$/,'').replace(/\s+/g,' ');
 return Object.prototype.hasOwnProperty.call(entries,key)?entries[key]:null;
}
