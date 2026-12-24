import {contestShareData,communityShareData,shareComposerLinks,PUBLIC_SITE_ORIGIN} from './publicShare';
import {normalizeTutorial} from './communityVideo';
const contest={id:'fixture',title:'Public round',type:'SOLO',status:'SCHEDULED',publicShare:true,startTime:'2099-01-01T12:00:00Z',inviteCode:'PRIVATE-SECRET',ownerEmail:'hidden@example.invalid',url:'https://evil.invalid'};
test('share is explicit public canonical only and rejects ambiguous/private/draft items',()=>{
 const data=contestShareData(contest)!;expect(data.url).toBe(PUBLIC_SITE_ORIGIN+'/contests/fixture');
 for(const patch of [{publicShare:false},{publicShare:undefined},{status:'DRAFT'},{status:'CANCELLED'},{type:'GROUP'},{type:undefined},{inviteOnly:true},{isPrivate:true},{visibility:'PRIVATE'},{id:'../secret'},{id:'a?token=x'}])expect(contestShareData({...contest,...patch})).toBeNull();
 const links=shareComposerLinks(data);
 expect(links.whatsApp).toMatch(/^https:\/\/wa\.me\/\?text=/);
 expect(links.mail).toMatch(/^mailto:\?subject=/);
 expect(decodeURIComponent(JSON.stringify({data,links}))).not.toMatch(/PRIVATE-SECRET|hidden@example|evil\.invalid/);
 expect(new URL(links.whatsApp).searchParams.get('text')).toContain(data.url);
});
test('only explicitly approved public community items with canonical ids share',()=>{
 const raw={id:'tutorial',title:'Graphs',visibility:'PUBLIC',approved:true,isCommunity:true,author:{email:'hidden@example.invalid'}};
 expect(communityShareData(normalizeTutorial(raw))?.url).toBe(PUBLIC_SITE_ORIGIN+'/practice/tutorial');
 for(const patch of [{visibility:'PRIVATE'},{approved:false},{isCommunity:false},{isCommunity:undefined},{approved:undefined},{visibility:undefined}])expect(communityShareData(normalizeTutorial({...raw,...patch}))).toBeNull();
});
