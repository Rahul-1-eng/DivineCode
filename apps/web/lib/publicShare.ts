// A fixed canonical public origin prevents copied preview URLs, account
// parameters, tracking identifiers, and user-controlled origins.
export const PUBLIC_SITE_ORIGIN='https://divine-code-web.vercel.app';
type ShareData={url:string;title:string;text:string};
const safeId=(id:unknown):id is string=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(id);
const cleanTitle=(title:unknown)=>typeof title==='string'?title.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim().slice(0,160):'';
export function contestShareData(raw:unknown):ShareData|null{
 if(!raw||typeof raw!=='object')return null;
 const c=raw as Record<string,any>;
 if(c.publicShare!==true||!safeId(c.id)||!['SOLO','MASHUP'].includes(c.type)||!['SCHEDULED','RUNNING','FROZEN','ENDED'].includes(c.status)||
 c.isPrivate===true||c.private===true||c.inviteOnly===true||c.requiresInvite===true||
 ['PRIVATE','INVITE_ONLY','INVITE','UNLISTED'].includes(String(c.visibility||'').toUpperCase())||
 ['PRIVATE','INVITE_ONLY','INVITE','UNLISTED'].includes(String(c.accessMode||'').toUpperCase()))return null;
 const title=cleanTitle(c.title);if(!title)return null;
 const url=PUBLIC_SITE_ORIGIN+'/contests/'+encodeURIComponent(c.id);
 const start=typeof c.startTime==='string'?new Date(c.startTime):null;
 const time=start&&Number.isFinite(start.getTime())?' · '+new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(start)+' IST':'';
 return {url,title,text:'Explore '+title+' on DivineCode'+time+'. Sign in on the platform to participate if registration is open.'};
}
export function communityShareData(raw:unknown):ShareData|null{
 if(!raw||typeof raw!=='object')return null;
 const c=raw as Record<string,any>;
 if(c.publicShare!==true||!safeId(c.id))return null;
 const title=cleanTitle(c.title);if(!title)return null;
 return {title,url:PUBLIC_SITE_ORIGIN+'/practice/'+encodeURIComponent(c.id),text:'Explore '+title+' in the DivineCode Community Hub.'};
}
export function shareComposerLinks(data:ShareData){
 // The recipient fields are deliberately absent; this only opens a composer.
 const body=data.text+'\n'+data.url;
 return {whatsApp:'https://wa.me/?text='+encodeURIComponent(body),mail:'mailto:?subject='+encodeURIComponent(data.title+' · DivineCode')+'&body='+encodeURIComponent(body)};
}
