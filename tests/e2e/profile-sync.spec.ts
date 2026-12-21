import {expect,test} from '@playwright/test';

test('profile keeps the contest rating and reports platform failures without a reload',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,content-type','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
  await page.addInitScript(()=>Reflect.deleteProperty(Navigator.prototype,'serviceWorker'));
  await page.route('**/api/auth/session',r=>r.fulfill({json:{user:{name:'Member',email:'member@example.org',id:'member'},expires:'2099-01-01'}}));
  await page.route('**/api/auth/api-token',r=>r.fulfill({json:{token:'fixture'}}));
  const cf={id:'cf',handle:'myhandle',rating:1625,platform:'CODEFORCES',lastSyncAt:'2026-05-01T12:00:00Z'};
  const lc={id:'lc',handle:'myhandle2',rating:1350,platform:'LEETCODE'};
  let loads=0,syncs=0;
  await page.route('**/api/v2/**',r=>{
    if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers});
    if (r.request().url().endsWith('/profile/me')){
      loads++;
      return r.fulfill({headers,json:{name:'Member',username:'member',rating:1724,externalHandles:[cf,lc],matchHistory:[],topicMastery:[],submissions:[],stats:{}}});
    }
    if(r.request().url().endsWith('/profile/sync-ratings')){
      syncs++;
      return r.fulfill({headers,json:{handles:[syncs===1?cf:{...cf,rating:1670},lc],globalRating:1500,
        updated:syncs===1?['LEETCODE']:['CODEFORCES','LEETCODE'],unavailable:syncs===1?['CODEFORCES']:[]}});
    }
    return r.fulfill({headers,json:{}});
  });
  await page.goto('/profile');
  const refresh=page.getByRole('button',{name:'Refresh platform stats'});
  await expect(page.getByText('1724',{exact:true})).toBeVisible();
  await expect(page.getByText('Estimated from solves · 1350')).toBeVisible();
  await refresh.click();
  await expect(page.getByText(/Could not refresh CODEFORCES/)).toBeVisible();
  await expect(page.getByText('Rating · 1625')).toBeVisible();
  await refresh.click();
  await expect(page.getByText('Rating · 1670')).toBeVisible();
  await expect(page.getByText(/Could not refresh/)).toHaveCount(0);
  await expect(page.getByText('1724',{exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(loads).toBe(1);
  expect(errors).toEqual([]);
});
