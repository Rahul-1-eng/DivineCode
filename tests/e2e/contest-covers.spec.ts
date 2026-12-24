import { test, expect } from '@playwright/test';
test('arena illustrations preserve contest links and distinct status', async ({page})=>{
  const errors:string[]=[]; page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{ Reflect.deleteProperty(Navigator.prototype,'serviceWorker'); });
  await page.route('**/api/auth/session',r=>r.fulfill({json:{}}));
  await page.route('**/api/auth/api-token',r=>r.fulfill({status:401,json:{}}));
  const now=new Date('2026-12-24T05:00:00.000Z'); await page.clock.setFixedTime(now);
  const common={durationMinutes:120,membersCount:0,problemsCount:4,description:'Fixture',codingProblemsCount:4,mcqCount:0};
  await page.route('**/api/v2/contests',r=>r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:[
    {...common,id:'official',title:'Graph round',isRated:true,communityRated:false,startTime:new Date(now.getTime()-60_000).toISOString(),difficultyEvidence:{state:'estimated',median:1450,known:3,total:4,source:'Fixture median'}},
    {...common,id:'community',title:'Array sorting',isRated:true,communityRated:true,startTime:new Date(now.getTime()+60_000).toISOString()},
    {...common,id:'practice',title:'Mixed practice',isRated:false,communityRated:false,mcqCount:2,codingProblemsCount:2,startTime:new Date(now.getTime()-24*3600_000).toISOString()}
  ]}));
  await page.goto('/contests');
  const official=page.getByRole('link',{name:'Open contest: Graph round'}), community=page.getByRole('link',{name:'Open contest: Array sorting'}), practice=page.getByRole('link',{name:'Open contest: Mixed practice'});
  await expect(page.locator('[data-contest-cover=arena]')).toBeVisible();
  await expect(official.locator('[data-contest-cover=official][data-cover-motif=graph] svg')).toBeVisible();
  await expect(community.locator('[data-contest-cover=community][data-cover-motif=sequence] svg')).toBeVisible();
  await expect(practice.locator('[data-contest-cover=practice][data-cover-motif=mixed] svg')).toBeVisible();
  await expect(official).toHaveAttribute('href','/contests/official');
  await expect(official.getByText('Official rated',{exact:true})).toBeVisible();
  await expect(official.getByText(/Estimated difficulty ~1450/)).toBeVisible();
  await expect(community.getByText('Community rated',{exact:true})).toBeVisible();
  await expect(practice.getByText('Unrated',{exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBeTruthy();
  expect(errors).toEqual([]);
});
