import {expect,test} from '@playwright/test';

const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,content-type','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
test.beforeEach(async({page})=>{
  await page.addInitScript(()=>Reflect.deleteProperty(Navigator.prototype,'serviceWorker'));
  await page.route('**/api/auth/session',r=>r.fulfill({json:{}}));
  await page.route('**/api/auth/api-token',r=>r.fulfill({status:401,json:{}}));
  await page.route('http://localhost:4000/**',r=>r.fulfill({headers,json:[]}));
});

test('a shared exercise supports guided replay and exact local retries with no paid calls',async({page})=>{
  const calls:string[]=[];
  page.on('request',r=>{if(r.url().includes('/api/v2/'))calls.push(r.url());});
  await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:undefined,configurable:true}));
  await page.goto('/brahmastras?pattern=window&seed=71');
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const nums=page.locator('ol b');
  await expect(nums).toHaveText(['3','7','4','3','7','7','9']);
  await button('Krishna’s hint').click();
  await expect(page.getByText(/A fixed number/)).toBeVisible();
  await button('Drona’s walkthrough').click();
  await button('Next step').click();
  await expect(page.getByText(/Drop 3 and add 7/)).toBeVisible();
  await page.getByLabel('Walkthrough step').press('End');
  await expect(page.getByText(/Best so far: 26/)).toBeVisible();
  await page.getByRole('button',{name:/Copy challenge link/}).click();
  await expect(page.getByText(/http.*brahmastras\?pattern=window&seed=71/)).toBeVisible();
  await button('Check answer').click();
  await expect(page.locator('article').getByRole('alert')).toContainText('whole number');
  await page.getByLabel('Your answer').fill('0');
  await button('Check answer').click();
  await expect(page.getByText(/The answer is 26/)).toBeVisible();
  await page.goto('/brahmastras');
  await expect(nums).toHaveText(['3','7','4','3','7','7','9']);
  await expect(page.getByText('0 / 1 correct · Retry')).toBeVisible();
  await page.getByLabel('Your answer').fill('26');
  await button('Check answer').click();
  await expect(page.getByText(/Next review/)).toBeVisible();
  await expect(page.getByText('1 / 2 correct')).toBeVisible();
  expect(calls).toEqual([]);
});

test('sprint runs three distinct questions, hides coaching and reviews mistakes',async({page})=>{
  await page.goto('/brahmastras');
  await page.getByRole('button',{name:/Start Arjun/}).click();
  const questions=new Set<string>();
  for(let i=1;i<=3;i++){
    await expect(page.getByText('Arjun · '+i+' of 3')).toBeVisible();
    await expect(page.getByRole('button',{name:/Krishna/})).toHaveCount(0);
    questions.add(await page.locator('article h2').innerText());
    await page.getByLabel('Your answer').fill('999');
    await page.getByRole('button',{name:i<3?'Submit & next':'Finish sprint'}).click();
  }
  expect(questions.size).toBe(3);
  await expect(page.getByRole('heading',{name:'0 of 3 correct'})).toBeVisible();
  await page.getByRole('button',{name:/Walk through/}).first().click();
  await expect(page.getByLabel('Walkthrough step')).toBeVisible();
  await page.getByRole('button',{name:/Breadth-first search/}).click();
  await expect(page.getByRole('img',{name:/Train connections/})).toBeVisible();
  await page.getByRole('button',{name:/Drona/}).click();
  await page.getByLabel('Walkthrough step').press('End');
  await expect(page.locator('article').getByText(/After .* G/)).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('daily practice preserves the current set until a suggested topic is confirmed',async({page})=>{
  let builds=0;
  await page.route('**/api/v2/training/plan',r=>{
    if(r.request().method()==='OPTIONS')return r.fulfill({headers,status:204});
    builds++;
    return r.fulfill({headers,json:{problems:[{id:'123A',title:'Example '+builds,tags:['math'],rating:1200}],retry:[],fetchedAt:Date.now()}});
  });
  await page.goto('/training');
  await expect(page.getByText(/123A · Example 1/)).toBeVisible();
  await page.getByRole('link',{name:'Brahmastras',exact:true}).click();
  await page.getByRole('button',{name:/Dynamic programming/}).click();
  await page.getByRole('link',{name:/Practise the topic/}).click();
  await expect(page.getByRole('combobox',{name:'Topic',exact:true})).toHaveValue('dp');
  await expect(page.getByText(/123A · Example 1/)).toBeVisible();
  expect(builds).toBe(1);
  await page.getByRole('button',{name:'Build set'}).click();
  await expect(page.getByText(/123A · Example 2/)).toBeVisible();
  expect(builds).toBe(2);
});

test('final standings stay visible, debrief follows attempts and feedback survives a network error',async({page})=>{
  await page.route('**/api/auth/session',r=>r.fulfill({json:{user:{name:'Member',email:'member@example.test'},expires:'2099-01-01T00:00:00Z'}}));
  await page.route('**/api/v2/training/results/demo',r=>r.fulfill({headers,json:{
    contestName:'Sample finals',date:new Date(),ratingBefore:1200,ratingAfter:1216,communityRated:false,ratingStatus:'rated',
    rank:2,solved:1,score:50,penalty:5,coins:30,missed:[],replay:[
      {minute:4,label:'A',verdict:'WRONG_ANSWER'},{minute:8,label:'B',verdict:'TIME_LIMIT_EXCEEDED'},
      {minute:12,label:'A',verdict:'ACCEPTED'}]
  }}));
  await page.route('**/api/v2/feedback/mine?*',r=>r.fulfill({headers,json:{success:true,submitted:false}}));
  let submissions=0;
  await page.route('**/api/v2/feedback',r=>{
    if(r.request().method()==='OPTIONS')return r.fulfill({headers,status:204});
    return r.fulfill({headers,status:++submissions===1?503:200,json:{success:submissions===2}});
  });
  await page.goto('/contests/demo/final');
  await expect(page.getByText('1 solved after a setback')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button',{name:'B',exact:true}).click();
  await expect(page.getByText(/Estimate your loop count/)).toBeVisible();
  await expect(page.getByRole('link',{name:/Try a related drill/})).toHaveAttribute('href','/brahmastras?pattern=window');
  const rate=page.getByRole('button',{name:'Rate this contest'});
  await rate.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(rate).toBeFocused();
  await rate.click();
  await page.getByRole('button',{name:'4 stars'}).click();
  await page.getByLabel('Comments (optional)').fill('Useful review');
  await page.getByRole('button',{name:'Send feedback'}).click();
  await expect(page.getByText(/Could not confirm delivery/)).toBeVisible();
  await expect(page.getByLabel('Comments (optional)')).toHaveValue('Useful review');
  await page.getByRole('button',{name:'Retry feedback'}).click();
  await expect(page.getByText(/Feedback received/)).toBeVisible();
  await expect(page.getByText(/1200 → 1216/)).toBeVisible();
});
