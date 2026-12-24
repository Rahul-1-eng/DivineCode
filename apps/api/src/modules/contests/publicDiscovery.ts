// Published contests are catalog-visible under the existing schema. Team
// invite codes are not public invitations; group/unknown modes are deliberately
// excluded from external sharing until explicit contest-level access exists.
export function contestPublishedForDiscovery(contest:unknown):boolean {
  if(!contest||typeof contest!=='object')return false;
  const c=contest as Record<string,any>;
  return ['SCHEDULED','RUNNING','FROZEN','ENDED'].includes(c.status) &&
    c.isPrivate!==true && c.private!==true && c.inviteOnly!==true && c.requiresInvite!==true &&
    !['PRIVATE','INVITE_ONLY','INVITE','UNLISTED'].includes(String(c.visibility||'').toUpperCase()) &&
    !['PRIVATE','INVITE_ONLY','INVITE','UNLISTED'].includes(String(c.accessMode||'').toUpperCase());
}
export function contestPublicShareAllowed(contest:unknown):boolean {
  if(!contestPublishedForDiscovery(contest))return false;
  const c=contest as Record<string,any>;
  return c.publicShare!==false && typeof c.id==='string' && /^[A-Za-z0-9_-]{1,128}$/.test(c.id) &&
    ['SOLO','MASHUP'].includes(c.type);
}

type DiscoveryIo={emit:(event:string,payload:unknown)=>unknown};
type DiscoveryDb={
 user:{upsert:(args:any)=>Promise<unknown>};
 notification:{create:(args:any)=>Promise<unknown>};
};
// This helper has no recipient-list access or email transport. The global
// notice lives only inside DivineCode; nonpublished contests have no side effects.
export async function announceContestDiscovery(contest:unknown,creatorName:string,io:DiscoveryIo|undefined,db:DiscoveryDb){
  if(!contestPublishedForDiscovery(contest))return false;
  const c=contest as {id:string;title:string};
  io?.emit('global_ticker',`⚡ Mashup Room Created: "${c.title}" by ${creatorName}`);
  await db.user.upsert({where:{id:'ALL'},update:{},create:{id:'ALL',username:'system_broadcast',email:'system@divinecode.local',name:'System Broadcast'}});
  const notification=await db.notification.create({data:{userId:'ALL',title:'🏆 New Contest Created',message:`${creatorName} created "${c.title}" — register now!`,link:`/contests/${c.id}`,type:'INFO',isRead:false}});
  io?.emit('new_notification',notification);
  return true;
}
