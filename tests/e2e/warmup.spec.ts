import {expect,test} from '@playwright/test';

test.beforeEach(async({page})=>{
  await page.addInitScript(()=>Reflect.deleteProperty(Navigator.prototype,'serviceWorker'));
  await page.route('**/api/auth/session',r=>r.fulfill({json:{}}));
});

test('a guest can rehearse, get a tailored question and retry privately',async({page})=>{
  await page.goto('/recruiter');
  await page.getByRole('link',{name:/Free interview warm-up/}).click();
  await expect(page.getByRole('heading',{name:'Interview warm-up'})).toBeVisible();
  const calls:string[]=[];
  page.on('request',req=>{
    if(req.url().includes('/api/v2/')||req.postData()?.includes('private draft'))calls.push(req.url());
  });
  const button=(name:string)=>page.getByRole('button',{name});
  await button('Start timer').click();
  await button('Pause timer').click();
  const notes=page.getByLabel('Answer notes');
  await notes.fill('private draft');
  await button('Review answer').click();
  await expect(page.locator('blockquote')).toHaveText('private draft');
  await page.getByText('Compare with an example').click();
  await expect(page.locator('article details p')).toBeVisible();
  await button('Get follow-up').click();
  await expect(page.getByRole('heading',{name:/The scans arrive/})).toBeVisible();
  await expect(notes).toHaveValue('');
  await button('Review answer').click();
  await button('Finish warm-up').click();
  await expect(page.getByRole('heading',{name:'Your next step'})).toBeVisible();
  await button('Practise again').click();
  await button('Review answer').click();
  const checks=page.locator('fieldset').getByRole('checkbox');
  await expect(checks).toHaveCount(3);
  for(const check of await checks.all())await check.check();
  await button('Get follow-up').click();
  await expect(page.getByRole('heading',{name:/8 KB/})).toBeVisible();
  await notes.fill('private draft');
  await button('System design').click();
  await expect(notes).toHaveValue('');
  await expect(page.getByRole('heading',{name:/Ten thousand students/})).toBeVisible();
  await button('Behavioral').click();
  await expect(page.getByRole('heading',{name:/a teammate disagreed/})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(calls).toEqual([]);
});

test('declining the microphone leaves the text rehearsal usable',async({page})=>{
  await page.addInitScript(()=>Object.defineProperty(navigator,'mediaDevices',{configurable:true,
    value:{getUserMedia:async()=>{throw Error('denied');}}}));
  await page.goto('/recruiter/warmup');
  await page.getByRole('button',{name:'Record answer'}).click();
  await expect(page.getByText(/Could not use your microphone|Recording is unavailable/)).toBeVisible();
  await page.getByLabel('Answer notes').fill('Text still works');
  await page.getByRole('button',{name:/Review answer/}).click();
  await expect(page.locator('blockquote')).toHaveText('Text still works');
});

test('recordings are local, deletable and stop when the question changes',async({page})=>{
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>{
      const context=new AudioContext();
      const output=context.createMediaStreamDestination();
      const tone=context.createOscillator();
      tone.connect(output);
      tone.start();
      await context.resume();
      Object.assign(window,{practiceStream:output.stream});
      return output.stream;
    }}});
  });
  await page.goto('/recruiter/warmup');
  const record=page.getByRole('button',{name:'Record answer'});
  const stop=page.getByRole('button',{name:'Stop recording'});
  await record.click();
  await expect(stop).toBeVisible();
  await expect(page.getByRole('timer')).toHaveText('1:30');
  await page.getByRole('button',{name:'Start timer'}).click();
  await expect(page.getByRole('timer')).toHaveText(/1:2\d/);
  await stop.click();
  await expect(page.locator('audio')).toHaveAttribute('src',/^blob:/);
  await page.getByRole('button',{name:'Delete recording'}).click();
  await expect(page.locator('audio')).toHaveCount(0);
  await record.click();
  await expect(stop).toBeVisible();
  await page.getByRole('button',{name:'Behavioral'}).click();
  await expect.poll(()=>page.evaluate(()=>(window as any).practiceStream.active)).toBe(false);
  await expect(record).toBeVisible();
});

test('a member sees verification availability before setup and in diagnostics',async({page})=>{
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,content-type'};
  await page.route('**/api/auth/session',r=>r.fulfill({json:{user:{name:'Member',email:'member@example.test'},expires:'2099-01-01T00:00:00Z'}}));
  await page.route('**/api/auth/api-token',r=>r.fulfill({json:{token:'test-only'}}));
  await page.route('**/api/v2/**',r=>r.fulfill({headers,json:{sessions:[]}}));
  await page.route('**/health',r=>r.fulfill({headers,json:{status:'ok'}}));
  await page.route('**/api/v2/recruiter/entitlement',r=>r.fulfill({headers,json:{
    success:true,isAdmin:false,guest:false,starterCoins:300,coins:0,phoneVerified:false,otpChannel:'NONE',sessionCostToday:100
  }}));
  await page.goto('/recruiter');
  await expect(page.getByText(/SMS verification is unavailable/)).toBeVisible();
  await expect(page.getByRole('link',{name:/Free interview warm-up/})).toBeVisible();
  await page.goto('/status');
  await expect(page.getByText(/SMS is unavailable/)).toBeVisible();
  await expect(page.getByText(/Database, Redis and queue responded/)).toBeVisible();
  await expect(page.getByRole('button',{name:'Check again'})).toBeEnabled();
});
