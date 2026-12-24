import {test,expect} from '@playwright/test';
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,content-type','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
test('public catalog and detail share only explicit published links, no dispatch on load',async({page})=>{
 await page.addInitScript(()=>{
   Reflect.deleteProperty(Navigator.prototype,'serviceWorker');
   (window as any).copiedShare=[];(window as any).nativeShares=[];
   Object.defineProperty(navigator,'clipboard',{value:{writeText:async(value:string)=>{(window as any).copiedShare.push(value);}},configurable:true});
   Object.defineProperty(navigator,'share',{value:async(value:unknown)=>{(window as any).nativeShares.push(value);},configurable:true});
 });
 let externalAttempts=0;
 await page.route('https://**/*',r=>{if(r.request().url().includes('wa.me'))externalAttempts++;return r.abort();});
 await page.route('**/api/auth/session',r=>r.fulfill({json:{user:{id:'fixture',name:'Fixture',email:'fixture@example.invalid'},expires:'2099-01-01T00:00:00Z'}}));
 await page.route('**/api/auth/api-token',r=>r.fulfill({json:{token:'fixture-token'}}));
 await page.route('http://localhost:4000/**',r=>r.fulfill({headers,json:[]}));
 const publicContest={id:'public-round',title:'Public round',type:'SOLO',status:'SCHEDULED',publicShare:true,startTime:'2099-01-01T00:00:00Z',endTime:'2099-01-01T01:00:00Z',durationMinutes:60,isRated:false,members:[],participants:[],problems:[],standings:[],teams:[],inviteCode:'SECRET-INTERNAL',ownerEmail:'private@example.invalid'};
 const draft={...publicContest,id:'draft-round',title:'Draft',status:'DRAFT',publicShare:false};
 const group={...publicContest,id:'group-round',title:'Group',type:'GROUP',publicShare:false};
 await page.route('**/api/v2/contests',r=>r.fulfill({headers,json:[publicContest,draft,group]}));
 await page.route('**/api/v2/contests/public-round',r=>r.fulfill({headers,json:publicContest}));
 await page.route('**/api/v2/contests/draft-round',r=>r.fulfill({headers,json:draft}));
 await page.goto('/contests');
 await expect(page.getByRole('link',{name:'Open contest: Public round'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Share public contest'})).toHaveCount(1);
 await expect(page.getByRole('link',{name:'WhatsApp composer ↗'})).toHaveCount(0);
 expect(externalAttempts).toBe(0);expect(await page.evaluate(()=>(window as any).nativeShares.length)).toBe(0);
 await page.getByRole('button',{name:'Share public contest'}).click();
 const panel=page.getByRole('region',{name:'Share contest invitation'});
 const url='https://divine-code-web.vercel.app/contests/public-round';
 await expect(panel.getByLabel('Public share link')).toHaveValue(url);
 const whatsapp=await panel.getByRole('link',{name:'WhatsApp composer ↗'}).getAttribute('href');
 const mail=await panel.getByRole('link',{name:'Email composer'}).getAttribute('href');
 expect(decodeURIComponent(whatsapp!)).toContain(url);expect(mail).toMatch(/^mailto:\?subject=/);
 expect(decodeURIComponent(whatsapp!+mail!)).not.toMatch(/SECRET-INTERNAL|private@example/);
 await panel.getByRole('button',{name:'Copy link'}).click();expect(await page.evaluate(()=>(window as any).copiedShare)).toEqual([url]);
 await panel.getByRole('button',{name:'Device share'}).click();expect(await page.evaluate(()=>(window as any).nativeShares[0].url)).toBe(url);
 expect(externalAttempts).toBe(0);
 await page.goto('/contests/public-round');
 await expect(page.getByRole('button',{name:'Share public contest'})).toBeVisible();
 await page.getByRole('button',{name:'Share public contest'}).click();await expect(page.getByLabel('Public share link')).toHaveValue(url);
 await page.goto('/contests/draft-round');await expect(page.getByRole('heading',{name:'Draft',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Share public contest'})).toHaveCount(0);
 expect(externalAttempts).toBe(0);
});
test('community sharing requires explicit approval and visibility; legacy card stays without an external link',async({page})=>{
 await page.addInitScript(()=>Reflect.deleteProperty(Navigator.prototype,'serviceWorker'));
 await page.route('https://**/*',r=>r.abort());
 await page.route('**/api/auth/session',r=>r.fulfill({json:{user:{id:'fixture',name:'Fixture',email:'fixture@example.invalid'},expires:'2099-01-01T00:00:00Z'}}));
 await page.route('**/api/auth/api-token',r=>r.fulfill({json:{token:'fixture-token'}}));
 await page.route('http://localhost:4000/**',r=>r.fulfill({headers,json:{rooms:[]}}));
 await page.route('**/api/v2/community/problems',r=>r.fulfill({headers,json:[
   {id:'tutorial',title:'Public tutorial',description:'Graph practice',visibility:'PUBLIC',approved:true,isCommunity:true,author:{email:'private@example.invalid'}},
   {id:'legacy',title:'Legacy tutorial',approved:true,visibility:'PUBLIC'},
   {id:'private',title:'Private tutorial',approved:true,visibility:'PRIVATE',isCommunity:true}
 ]}));
 await page.goto('/community');
 await expect(page.getByRole('heading',{name:'Public tutorial'})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Legacy tutorial'})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Private tutorial'})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Share public tutorial'})).toHaveCount(1);
 await expect(page.getByRole('link',{name:'WhatsApp composer ↗'})).toHaveCount(0);
 await page.getByRole('button',{name:'Share public tutorial'}).click();
 const panel=page.getByRole('region',{name:'Share tutorial'});
 await expect(panel.getByLabel('Public share link')).toHaveValue('https://divine-code-web.vercel.app/practice/tutorial');
 const href=await panel.getByRole('link',{name:'WhatsApp composer ↗'}).getAttribute('href');
 expect(decodeURIComponent(href!)).not.toContain('private@example');
});
