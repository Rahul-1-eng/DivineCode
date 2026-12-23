import { expect, test } from '@playwright/test';

const problems = ['2000A','2001B','2002C'].map((id,i)=>({id,title:'Practice '+(i+1),rating:1100+i*100,tags:['dp'],solvedCount:50,url:'https://codeforces.com/problemset/problem/'+id.slice(0,4)+'/'+id.slice(4)}));
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,authorization'};
const data = {problems,personalized:false,fetchedAt:Date.now(),stale:false};
test.beforeEach(async ({page})=>{
  await page.route('**/api/auth/session',r=>r.fulfill({json:{}}));
  await page.route('http://localhost:4000/api/v2/training/**',r=>r.fulfill({headers,json:data}));
  await page.route('http://localhost:4000/api/v2/problems/catalog?**',r=>r.fulfill({headers,json:{...data,total:3,nextOffset:null}}));
  await page.route('http://localhost:4000/api/v2/proxy/live-contests',r=>r.fulfill({headers,json:{success:true,contests:[{id:2001,name:'Testing Round',startTimeSeconds:Math.floor(Date.UTC(2027,0,2)/1000)}]}}));
});

test('daily practice, reviews and the contest builder stay connected',async ({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  // Full reloads must keep using the fixture API. Emulate a browser without
  // service workers so Workbox never tries to use a blocked registration.
  await page.addInitScript(() => { Reflect.deleteProperty(Navigator.prototype, 'serviceWorker'); });
  await page.clock.setFixedTime(new Date(2026,11,17,9));
  await page.goto('/training');
  await expect(page.getByText('2000A · Practice 1',{exact:false})).toBeVisible();
  await page.getByRole('combobox',{name:'Topic',exact:true}).selectOption('dp');
  const payload = page.waitForRequest(r=>r.method()==='POST' && r.url().endsWith('/training/plan'));
  await page.getByRole('button',{name:'Build set'}).click();
  expect((await payload).postDataJSON()).toMatchObject({topic:'dp',target:1200,size:3});
  await expect(page.getByText(/Dynamic programming ·/)).toBeVisible();
  const first = page.getByRole('article').first();
  await first.getByRole('button',{name:'Mark done'}).click();
  await first.getByRole('button',{name:'Save',exact:true}).click();
  await first.getByRole('button',{name:'Review tomorrow'}).click();
  await page.reload();
  await expect(page.getByText(/1 of 3 complete/)).toBeVisible();
  await expect(page.getByRole('combobox',{name:'Topic',exact:true})).toHaveValue('dp');
  await page.getByRole('button',{name:'Saved',exact:true}).click();
  await expect(page.getByRole('article')).toHaveCount(1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.getByRole('button',{name:'Today',exact:true}).click();
  await page.getByRole('link',{name:'Use in contest'}).click();
  await page.getByRole('button',{name:'Import practice set'}).click();
  await expect(page.getByText('Selected problems (3)')).toBeVisible();
  await page.goto('/');
  await expect(page.getByText('1 of 3 done')).toBeVisible();
  await expect(page.getByText(/Testing Round/)).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-atmosphere','morning');
  await page.getByLabel('Appearance settings',{exact:true}).click();
  await page.getByLabel('Animate scenery').uncheck();
  await expect(page.locator('html')).toHaveAttribute('data-scenery','off');
  await page.clock.setFixedTime(new Date(2026,11,18,22));
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-scenery','off');
  await expect(page.locator('html')).toHaveAttribute('data-atmosphere','night');
  await page.getByRole('link',{name:'1 due for review'}).click();
  await page.getByRole('button',{name:'Reviewed',exact:true}).click();
  await expect(page.getByRole('status')).toHaveText(/2026-12-21/);
  expect(errors).toEqual([]);
});

test('shared set is separate from daily practice and invalid links do not auto-import',async ({page})=>{
  await page.goto('/training?set=2000A,2001B,2002C');
  await expect(page.getByRole('heading',{name:'Shared set'})).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(3);
  await page.route('**/training/set?ids=invalid',r=>r.fulfill({headers,status:400,json:{error:'Invalid set'}}));
  await page.goto('/contests/create?set=invalid');
  await expect(page.getByRole('alert').filter({hasText:'Invalid set'})).toContainText('Invalid set');
  await expect(page.getByRole('button',{name:'Import practice set'})).toHaveCount(0);
});

test('home respects reduced motion, theme and viewport',async ({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-scenery','off');
  await page.getByLabel('Appearance settings',{exact:true}).click();
  await page.getByLabel('Color mode').selectOption('light');
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  const box=await page.getByLabel('Color mode').boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x+box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test('reset page hydrates, including a missing token',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/reset-password');
  await expect(page.getByText(/invalid or missing reset token/i)).toBeVisible();
  expect(errors).toEqual([]);
});

test('private Skill Passport is opt-in and displays evidence rather than a predicted score',async({page})=>{
  let calls=0;
  await page.route('**/api/auth/session',r=>r.fulfill({json:{user:{name:'Fixture',email:'fixture@example.test'},expires:'2030-01-01T00:00:00Z'}}));
  await page.route('**/api/auth/api-token',r=>r.fulfill({json:{token:'fixture-only'}}));
  await page.route('**/api/v2/training/evidence',r=>{
    if(r.request().method()==='OPTIONS')return r.fulfill({headers});
    calls++;
    return r.fulfill({headers,json:{period:{from:'2026-09-23T00:00:00Z',to:'2026-12-22T00:00:00Z',days:90},source:'DivineCode internal judge',
      attempts:5,acceptedAttempts:2,distinctProblems:3,uniqueSolved:1,untagged:0,lastAccepted:null,
      sampleLimit:500,truncated:false,topicCount:1,topics:[{topic:'graphs',tried:3,solved:1}],focus:[{topic:'graphs',tried:3,solved:1}]}});
  });
  await page.goto('/training');
  const passport=page.getByRole('region',{name:'Private Skill Passport'});
  await expect(passport.getByRole('heading',{name:'Skill Passport'})).toBeVisible();
  expect(calls).toBe(0);
  await passport.getByRole('button',{name:'View my evidence'}).click();
  await expect(passport.getByText('distinct problems solved')).toBeVisible();
  await expect(passport.getByText('graphs: revisit 2 unsolved problems.')).toBeVisible();
  const compass=page.getByRole('region',{name:'Know what to practice next.'});
  await expect(compass.getByRole('heading',{name:'Focus on Graphs & trees'})).toBeVisible();
  await expect(compass.getByRole('group',{name:'Graphs & trees practice milestone'})).toContainText('Internal judge: 1/3 distinct accepted');
  expect(calls).toBe(1);
  await expect(passport.getByText(/not a certification, hiring prediction/)).toBeVisible();
});

test('learning compass personalizes guest practice, retains milestones and teaches a trace',async({page})=>{
 await page.addInitScript(()=>Reflect.deleteProperty(Navigator.prototype,'serviceWorker'));
 await page.clock.setFixedTime(new Date(2026,11,23,9));
 await page.goto('/training');
 const compass=page.getByRole('region',{name:'Know what to practice next.'});
 await expect(compass).toBeVisible();
 await expect(compass.getByRole('heading',{name:'Start with Implementation'})).toBeVisible();
 await compass.getByLabel('Learning goal').selectOption('interview');
 await compass.getByLabel('Time available').selectOption('60');
 const payload=page.waitForRequest(r=>r.method()==='POST' && r.url().endsWith('/training/plan'));
 await compass.getByRole('button',{name:'Build recommended set'}).click();
 expect((await payload).postDataJSON()).toMatchObject({topic:'implementation',target:1200,size:5});
 await expect(page.getByRole('region',{name:'Practice problems'}).getByRole('article')).toHaveCount(3);
 await page.getByRole('region',{name:'Practice problems'}).getByRole('button',{name:'Mark done'}).first().click();
 await expect(compass.getByRole('group',{name:'Dynamic programming practice milestone'})).toContainText('1 self-marked distinct problem');
 await page.reload();
 await expect(compass.getByLabel('Learning goal')).toHaveValue('interview');
 await expect(compass.getByLabel('Time available')).toHaveValue('60');
 await compass.getByText('Interactive concept lab · Binary search').click();
 await compass.getByLabel('Search target').selectOption('17');
 await compass.getByRole('button',{name:'Start search'}).click();
 for(let i=0;i<8;i++){const b=compass.getByRole('button',{name:'Next comparison'});if(await b.isDisabled())break;await b.click();}
 await expect(compass.getByText('The interval is empty; 17 is not in the array.')).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('focus studio remembers manual stages and visual graph/DP labs work',async({page})=>{
 await page.addInitScript(()=>Reflect.deleteProperty(Navigator.prototype,'serviceWorker'));
 await page.clock.setFixedTime(new Date(2026,11,23,9));
 await page.goto('/training');
 const focus=page.getByRole('region',{name:'Make this session count.'});
 await expect(focus.getByRole('timer')).toHaveText('5:00');
 await focus.getByRole('button',{name:'Start timer'}).click();
 await expect(focus.getByRole('button',{name:'Pause timer'})).toBeVisible();
 await focus.getByRole('button',{name:'Pause timer'}).click();
 await focus.getByRole('button',{name:'Mark stage complete'}).click();
 await expect(focus.getByRole('timer')).toHaveText('20:00');
 await page.reload();
 await expect(focus.getByRole('timer')).toHaveText('20:00');
 await focus.getByRole('button',{name:'Mark stage complete'}).click();
 await focus.getByRole('button',{name:'Finish session'}).click();
 await expect(focus.getByRole('timer')).toHaveText('Done');
 await focus.getByRole('button',{name:'Start another session'}).click();
 await expect(focus.getByRole('timer')).toHaveText('5:00');
 const labs=page.getByRole('region',{name:'See the algorithm, not just the code.'});
 await labs.getByText('Graph traversal · Breadth-first search').click();
 for(let i=0;i<6;i++)await labs.getByRole('button',{name:'Visit next node'}).click();
 await expect(labs.getByText(/Queue empty; traversal finished/)).toBeVisible();
 await labs.getByText('Dynamic programming · Climbing stairs').click();
 for(let i=0;i<6;i++)await labs.getByRole('button',{name:'Compute next state'}).click();
 await expect(labs.getByText(/13 ways to reach stair 6/)).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
