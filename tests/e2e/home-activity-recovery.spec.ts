import {test,expect} from '@playwright/test';
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,authorization'};
const session={user:{name:'Fixture Member',email:'fixture@example.invalid',id:'fixture'},expires:'2030-01-01T00:00:00Z'};
const profile={username:'fixture-member',coins:300,rating:1276,activity:[{date:new Date().toISOString().slice(0,10),count:4}]};
test.beforeEach(async({page})=>{
  await page.addInitScript(()=>Reflect.deleteProperty(Navigator.prototype,'serviceWorker'));
  await page.route('**/api/auth/session',r=>r.fulfill({json:session}));
  await page.route('**/api/auth/api-token',r=>r.fulfill({json:{token:'fixture-only'}}));
  await page.route('**/api/v2/leaderboard/global',r=>r.fulfill({headers,json:[]}));
  await page.route('**/api/v2/proxy/live-contests',r=>r.fulfill({headers,json:{success:true,contests:[]}}));
});
test('home activity automatically recovers a temporary backend error',async({page})=>{
  let requests=0;
  await page.route('**/api/v2/profile/me?view=home',r=>{
    if(r.request().method()==='OPTIONS')return r.fulfill({headers});
    requests++;
    expect(r.request().headers().authorization).toBe('Bearer fixture-only');
    return requests===1?r.fulfill({headers,status:503,json:{error:'Starting'}}):r.fulfill({headers,json:profile});
  });
  await page.goto('/');
  await expect(page.getByRole('heading',{name:'Submission History'})).toBeVisible({timeout:20000});
  await expect(page.getByRole('link',{name:'fixture-member',exact:true})).toBeVisible();
  await expect(page.getByText('1276',{exact:true})).toBeVisible();
  expect(requests).toBe(2);
  await expect(page.getByText('Activity unavailable',{exact:true})).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
test('rejected identity stops retries and never displays fabricated activity or wallet data',async({page})=>{
  let requests=0;
  await page.route('**/api/v2/profile/me?view=home',r=>{
    if(r.request().method()==='OPTIONS')return r.fulfill({headers});
    requests++;
    return r.fulfill({headers,status:401,json:{error:'Invalid session'}});
  });
  await page.goto('/');
  await expect(page.getByRole('alert').filter({hasText:'Your activity session could not be verified'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Submission History'})).toHaveCount(0);
  await expect(page.getByRole('link',{name:'fixture-member',exact:true})).toHaveCount(0);
  await page.waitForTimeout(2500);
  expect(requests).toBe(1);
});
test('unavailable bridge never sends an anonymous private profile request',async({page})=>{
  let requests=0;
  await page.route('**/api/auth/api-token',r=>r.fulfill({status:401,json:{error:'No session'}}));
  await page.route('**/api/v2/profile/me?view=home',r=>{requests++;return r.fulfill({headers,status:401,json:{}})});
  await page.goto('/');
  await expect(page.getByRole('alert').filter({hasText:'Your activity session could not be verified'})).toBeVisible();
  expect(requests).toBe(0);
});

test('full profile explains rejected session and offers existing account sign-in',async({page})=>{
  let requests=0;
  await page.route('**/api/v2/profile/me',r=>{
    if(r.request().method()==='OPTIONS')return r.fulfill({headers});
    requests++;
    return r.fulfill({headers,status:401,json:{error:'Invalid session'}});
  });
  await page.goto('/profile');
  await expect(page.getByRole('heading',{name:'Profile unavailable'})).toBeVisible();
  await expect(page.getByRole('alert').filter({hasText:'Your session could not be verified'})).toBeVisible();
  await expect(page.getByRole('link',{name:'Sign in again'})).toHaveAttribute('href','/signin');
  await expect(page.getByRole('link',{name:'Connection check'})).toHaveAttribute('href','/status');
  expect(requests).toBe(1);
});
test('full profile recovers a transient request with verified auth',async({page})=>{
  let requests=0;
  await page.route('**/api/v2/profile/me',r=>{
    if(r.request().method()==='OPTIONS')return r.fulfill({headers});
    requests++;
    expect(r.request().headers().authorization).toBe('Bearer fixture-only');
    return requests===1?r.fulfill({headers,status:503,json:{error:'Starting'}}):r.fulfill({headers,json:{...profile,externalHandles:[],ratingHistory:[],activityLog:[],matchHistory:[],topicMastery:[],submissions:[],stats:{totalAccepted:4,accuracy:80}}});
  });
  await page.goto('/profile');
  await expect(page.getByText('1276',{exact:true})).toBeVisible({timeout:20000});
  expect(requests).toBe(2);
  await expect(page.getByRole('heading',{name:'Profile unavailable'})).toHaveCount(0);
});
