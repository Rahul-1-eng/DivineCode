import {test,expect} from '@playwright/test';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=','base64');
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,content-type','Access-Control-Allow-Methods':'GET,POST,PUT,DELETE,OPTIONS'};
const fixture={id:'2000A',title:'Array sorting',rating:800,tags:['sortings'],solvedCount:12,url:'https://codeforces.com/problemset/problem/2000/A'};
test.beforeEach(async({page})=>{
 await page.addInitScript(()=>Reflect.deleteProperty(Navigator.prototype,'serviceWorker'));
 await page.route('**/api/auth/session',r=>r.fulfill({json:{user:{id:'owner',name:'Owner',email:'owner@example.invalid'},expires:'2099-01-01T00:00:00Z'}}));
 await page.route('**/api/auth/api-token',r=>r.fulfill({json:{token:'mock-token'}}));
 await page.route('http://localhost:4000/**',r=>r.fulfill({headers,json:[]}));
 await page.route('**/api/v2/problems/catalog?*',r=>r.fulfill({headers,json:{problems:[fixture],total:1,nextOffset:null,fetchedAt:new Date().toISOString(),stale:false}}));
});
test('create artwork is optional and explicit consent is required before the atomic contest request',async({page})=>{
 let posted:any;
 await page.route('**/api/v2/contests',r=>{
  if(r.request().method()==='OPTIONS')return r.fulfill({headers});
  if(r.request().method()==='POST'){posted=r.request().postDataJSON();return r.fulfill({headers,status:400,json:{error:'Fixture stopped before creation'}});}
  return r.fulfill({headers,json:[]});
 });
 await page.goto('/contests/create');
 const cover=page.getByRole('region',{name:'Contest cover editor'});
 await expect(cover.getByText('Generated artwork preview; no image upload required.')).toBeVisible();
 await cover.getByLabel('Optional contest cover image').setInputFiles({name:'cover.png',mimeType:'image/png',buffer:png});
 await expect(cover.locator('img[data-custom-cover=loaded]')).toBeVisible();
 const consent=cover.getByLabel(/I have rights to this artwork/);
 await expect(consent).not.toBeChecked();
 await page.getByRole('button',{name:/Next: Add Problems/}).click();
 await page.getByRole('button',{name:'Add',exact:true}).click();
 await page.getByRole('button',{name:/Review contest/}).click();
 await page.getByRole('button',{name:'Create contest',exact:true}).click();expect(posted).toBeUndefined();
 await page.getByRole('button',{name:'Step 1: Contest Details'}).click();await consent.check();
 await page.getByRole('button',{name:'Step 3: Review & Launch'}).click();
 await page.getByRole('button',{name:'Create contest',exact:true}).click();
 await expect.poll(()=>posted?.cover?.consent).toBe(true);expect(posted.cover.image).toMatch(/^data:image\/(png|jpeg);base64,/);expect(posted.cover.image.length).toBeLessThanOrEqual(174787);
});
test('owner can upload replacement and remove it while generated artwork stays available',async({page})=>{
 let requests:string[]=[];const contest={id:'cover-edit',title:'Cover fixture',status:'SCHEDULED',canManage:true,coverRevision:'rev-1',hasCustomCover:true,problems:[],members:[]};
 await page.route(/\/api\/v2\/contests\/cover-edit(?:\?.*)?$/,r=>r.fulfill({headers,json:contest}));
 await page.route('**/api/v2/contests/cover-edit/cover?rev=*',r=>r.fulfill({headers,contentType:'image/png',body:png}));
 await page.route('**/api/v2/contests/cover-edit/cover',r=>{
  if(r.request().method()==='OPTIONS')return r.fulfill({headers});
  requests.push(r.request().method());
  if(r.request().method()==='PUT'){expect(r.request().postDataJSON()).toMatchObject({consent:true,image:expect.stringMatching(/^data:image\//)});return r.fulfill({headers,json:{hasCustomCover:true,coverRevision:'rev-2'}});}
  return r.fulfill({headers,json:{hasCustomCover:false,coverRevision:null}});
 });
 await page.goto('/contests/cover-edit/edit');const cover=page.getByRole('region',{name:'Contest cover editor'});
 await expect(cover.locator('img[data-custom-cover=loaded]')).toBeVisible();
 await cover.getByLabel('Optional contest cover image').setInputFiles({name:'replacement.png',mimeType:'image/png',buffer:png});
 await expect(cover.getByRole('button',{name:'Save uploaded cover'})).toBeDisabled();
 await cover.getByLabel(/I have rights to this artwork/).check();await cover.getByRole('button',{name:'Save uploaded cover'}).click();
 await expect(cover.getByText('Contest artwork updated.')).toBeVisible();
 await cover.getByRole('button',{name:'Remove uploaded cover'}).click();
 await expect(cover.getByText('Uploaded cover removed. Generated artwork restored.')).toBeVisible();await expect(cover.getByText('Generated artwork preview; no image upload required.')).toBeVisible();
 expect(requests).toEqual(['PUT','DELETE']);
});
test('arena shows custom public artwork and keeps generated fallback when cover fails',async({page})=>{
 const scheduled=(id:string)=>({id,title:id==='good'?'Custom art round':'Broken cover round',status:'SCHEDULED',hasCustomCover:true,coverRevision:'rev-1',isRated:false,startTime:'2099-01-01T00:00:00Z',durationMinutes:120,problemsCount:3});
 await page.route('**/api/v2/contests',r=>r.fulfill({headers,json:[scheduled('good'),scheduled('bad')]}));
 await page.route('**/api/v2/contests/good/cover?*',r=>r.fulfill({headers,contentType:'image/png',body:png}));
 await page.route('**/api/v2/contests/bad/cover?*',r=>r.fulfill({headers,status:404,json:{error:'missing'}}));
 await page.goto('/contests');
 const good=page.getByRole('link',{name:'Open contest: Custom art round'});
 const bad=page.getByRole('link',{name:'Open contest: Broken cover round'});
 await expect(good).toBeVisible();await good.scrollIntoViewIfNeeded();await expect(good.locator('img[data-custom-cover=loaded]')).toBeVisible();
 await expect(bad).toBeVisible();await bad.scrollIntoViewIfNeeded();await expect(bad.locator('img[data-custom-cover]')).toHaveCount(0);await expect(bad.locator('[data-contest-cover] svg')).toBeVisible();
});
