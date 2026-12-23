import {expect,test} from '@playwright/test';

const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,content-type','Access-Control-Allow-Methods':'GET, POST, PUT, OPTIONS'};
test.beforeEach(async({page})=>{
  await page.addInitScript(()=>Reflect.deleteProperty(Navigator.prototype,'serviceWorker'));
  await page.route('**/api/auth/session',r=>r.fulfill({json:{}}));
  await page.route('**/api/auth/api-token',r=>r.fulfill({status:401,json:{}}));
  await page.route('http://localhost:4000/**',r=>r.fulfill({headers,json:{success:true,contests:[]}}));
});

test('home is visible with scripts disabled',async({browser,baseURL})=>{
  const page=await browser.newPage({javaScriptEnabled:false,baseURL});
  try{
    await page.goto('/');
    await expect(page.locator('h1')).toContainText('Train today');
    expect(await page.locator('h1').evaluate(heading=>{
      for(let el:Element|null=heading;el;el=el.parentElement)if(getComputedStyle(el).opacity==='0')return false;
      return true;
    })).toBe(true);
  }finally{await page.close();}
});

test('shortcuts persist, cap at three and reject unknown stored links',async({page})=>{
  await page.goto('/');
  await page.evaluate(()=>localStorage.setItem('dc:tool-shortcuts',JSON.stringify(['/unknown','/training','/training'])));
  await page.reload();
  const nav=page.getByRole('navigation',{name:'Your shortcuts'});
  await expect(nav.getByRole('link')).toHaveCount(1);
  const favorite=(title:string)=>page.getByRole('button',{name:'Favorite '+title,exact:true});
  await favorite('Incident room').click();
  await favorite('Project Mentor').click();
  await favorite('Résumé review').click();
  await expect(page.getByText(/You have three shortcuts/)).toBeVisible();
  await expect(nav.getByRole('link')).toHaveCount(3);
  await favorite('Project Mentor').click();
  await page.reload();
  await expect(nav.getByRole('link')).toHaveCount(2);
  await expect(nav.getByRole('link',{name:'Incident room'})).toHaveAttribute('href','/incident-room');
});

test('search returns focus and appearance closes outside',async({page})=>{
  await page.goto('/');
  const search=page.getByRole('button',{name:'Find a page'});
  const appearance=page.locator('summary[aria-label="Appearance settings"]');
  await appearance.click();
  await expect(page.getByLabel('Color mode')).toBeVisible();
  await page.locator('h1').click();
  await expect(page.getByLabel('Color mode')).toBeHidden();
  await search.click();
  await expect(page.getByLabel('Search DivineCode')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(search).toBeFocused();
});

test('sign-in recovery and a single Google redirect with an allowed return page',async({page})=>{
  let started=0;
  let destination='';
  await page.route('**/api/auth/providers',r=>r.fulfill({json:{google:{type:'oauth'},credentials:{type:'credentials'}}}));
  await page.route('**/api/auth/csrf',r=>r.fulfill({json:{csrfToken:'test'}}));
  await page.route('**/api/auth/callback/credentials',r=>r.abort());
  await page.route('**/api/auth/signin/google',async r=>{
    started++;
    destination=new URLSearchParams(r.request().postData()||'').get('callbackUrl')||'';
    await r.fulfill({json:{url:'/status'}});
  });
  await page.goto('/signin?next=recruiter&error=AccessDenied');
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Google');
  await page.locator('#auth-handle').fill('member');
  await page.locator('#auth-password').fill('example');
  await page.getByRole('button',{name:'Show password'}).click();
  await expect(page.locator('#auth-password')).toHaveAttribute('type','text');
  await page.locator('button[type=submit]').click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText('retry');
  await expect(page.locator('button[type=submit]')).toBeEnabled();
  await page.getByRole('button',{name:'Continue with Google'}).click();
  await expect(page).toHaveURL(/\/status$/);
  expect(started).toBe(1);
  expect(destination).toBe('/recruiter');
});

test('support chat retries once on request without duplicating the message',async({page})=>{
  let count=0;
  await page.route('**/api/v2/ai/chat',r=>{
    if(r.request().method()==='OPTIONS')return r.fulfill({headers});
    count++;
    return r.fulfill({headers,status:count===1?429:200,json:count===1?{}:{reply:'Pick a topic in Daily practice.'}});
  });
  await page.goto('/');
  await page.getByLabel('Open support chat').click();
  await page.getByRole('textbox',{name:'Message'}).fill('Where can I start?');
  await page.getByLabel('Send support message').click();
  await page.getByRole('button',{name:'Retry message'}).click();
  await expect(page.getByText('Pick a topic in Daily practice.')).toBeVisible();
  await expect(page.getByText('Where can I start?')).toHaveCount(1);
  expect(count).toBe(2);
  await page.keyboard.press('Escape');
  await expect(page.getByLabel('Open support chat')).toBeFocused();
});

test('interview and daily games show feedback only after server grading',async({page})=>{
  const options=['First selection','Second selection'];
  await page.route('**/api/v2/interview/questions',r=>r.fulfill({headers,json:[
    {id:'item',prompt:'Which option?',title:'Example',options,trackId:'sample'}
  ]}));
  await page.route('**/api/v2/interview/questions/item/check',r=>r.fulfill({headers,json:{
    correct:false,correctIndices:[1],explanation:'Explanation from the server'
  }}));
  await page.goto('/interview');
  await expect(page.getByText('Explanation from the server',{exact:false})).toHaveCount(0);
  await page.getByRole('button',{name:/First selection/}).click();
  await expect(page.getByText('Explanation from the server',{exact:false})).toBeVisible();
  await page.route('**/api/v2/ai-dataset',r=>r.fulfill({headers,json:{problems:[]}}));
  await page.route('**/api/v2/mcqs',r=>r.fulfill({headers,json:[{id:9,type:'logical',question:'Pick one',options}]}));
  await page.route('**/api/v2/mcqs/check',r=>r.fulfill({headers,json:{score:1,answers:{9:1}}}));
  await page.goto('/practice');
  await page.getByRole('button',{name:/Logical & Reasoning/}).click();
  await page.getByRole('button',{name:/Second selection/}).click();
  await page.getByRole('button',{name:/Submit Answers/}).click();
  await expect(page.getByText('Session Complete!')).toBeVisible();
});

test('guest sign-in waits for cold API and sends one creation request',async({page})=>{
  let warmed=0,posts=0;
  await page.route('**/api/v2/release',r=>{
    warmed++;
    return r.fulfill({headers,status:warmed===1?503:200,json:warmed===1?{}:{app:'DivineCode'}});
  });
  await page.route('**/api/auth/providers',r=>r.fulfill({json:{credentials:{type:'credentials'}}}));
  await page.route('**/api/auth/csrf',r=>r.fulfill({json:{csrfToken:'test'}}));
  await page.route('**/api/auth/callback/credentials',r=>{
    posts++;
    const form=new URLSearchParams(r.request().postData()||'');
    expect(form.get('guest')).toBe('true');
    expect(form.get('callbackUrl')).toBe('/resume');
    return r.fulfill({json:{url:'/resume'}});
  });
  await page.goto('/signin?next=resume');
  const guest=page.getByRole('button',{name:/Guest Mode/});
  await expect(guest).toHaveCount(1);
  await guest.evaluate((button:HTMLButtonElement)=>{button.click();button.click();});
  await expect(page).toHaveURL(/\/resume$/);
  expect(warmed).toBe(2);
  expect(posts).toBe(1);
});

test('visual journey and overflow navigation preserve every main destination',async({page})=>{
  await page.goto('/');
  const journey=page.getByRole('region',{name:'Your DivineCode journey'});
  await expect(journey.getByRole('link')).toHaveCount(3);
  const summary=page.locator('summary[aria-label="Browse navigation"]');
  await summary.click();
  const menu=page.locator('.dc-overflow');
  for(const href of ['/training','/recruiter','/practice','/duel','/contests','/community']){
    await expect(menu.locator('a[href="'+href+'"]')).toBeVisible();
  }
  await page.keyboard.press('Escape');
  await expect(menu).not.toHaveAttribute('open','');
  await expect(summary).toBeFocused();
  const skip=page.getByRole('link',{name:'Skip to page content'});
  await skip.focus();
  await expect(skip).toBeFocused();
  await expect(skip).toHaveAttribute('href','#dc-page-content');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('Daily Arena is additive, accessible, private, and persists a correct guest solution',async({page,context})=>{
  const {dailyPuzzle,utcDay}=await import('../../apps/web/lib/dailyArena');
  const day=utcDay();
  await page.goto('/');
  await page.getByRole('link',{name:/Daily Arena · One challenge today/}).click();
  await expect(page.getByRole('heading',{name:'One puzzle. One step stronger.'})).toBeVisible();
  await page.getByRole('button',{name:/Builder/}).click();
  const answer=page.getByRole('textbox',{name:'Your answer (integer)'});
  await answer.fill('not-a-number');
  await page.getByRole('button',{name:'Check answer'}).click();
  await expect(page.getByRole('alert')).toContainText('whole number');
  await page.getByRole('button',{name:'Need a hint?'}).click();
  await expect(page.locator('#arena-hint')).toBeVisible();
  await answer.fill(String(dailyPuzzle(day,'builder').answer));
  await page.getByRole('button',{name:'Check answer'}).click();
  await expect(page.getByText('Correct! Level solved.')).toBeVisible();
  await expect(page.getByRole('progressbar',{name:"Today's levels solved"})).toHaveJSProperty('value',1);
  await page.reload();await page.getByRole('button',{name:/Builder/}).click();
  await expect(page.getByText('Correct! Level solved.')).toBeVisible();
  await page.getByRole('button',{name:/Contender/}).click();
  await page.getByRole('button',{name:'Reveal solution'}).click();
  await expect(page.getByText('Solution revealed · practice only')).toBeVisible();
  await expect(page.getByRole('progressbar',{name:"Today's levels solved"})).toHaveJSProperty('value',1);
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('Engineering Studio preserves free accessible video, transcript, steps, quizzes and career navigation',async({page})=>{
  await page.goto('/studio');
  await expect(page.getByRole('heading',{name:/See how it works/})).toBeVisible();
  await expect(page.getByLabel('Cache aside narrated video lesson')).toHaveAttribute('preload','none');
  await page.getByRole('button',{name:'Listen only'}).click();
  await expect(page.getByLabel('Cache aside audio-only narration')).toBeVisible();
  await expect(page.locator('video')).toHaveCount(0);
  await page.getByRole('button',{name:'Read only'}).click();
  await expect(page.getByText('Read-only mode. No media is downloaded.')).toBeVisible();
  await page.getByText('Read the full transcript').click();
  await expect(page.getByText('A client requests data. The service first looks for a cached copy.')).toBeVisible();
  await page.getByRole('button',{name:'Next',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Miss: read and fill'})).toBeVisible();
  await page.getByRole('radio',{name:'Cache expiry or invalidation'}).check();
  await page.getByRole('button',{name:'Check my understanding'}).click();
  await expect(page.getByText('Correct.',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:/Grounded AI with RAG/}).click();
  await expect(page.getByLabel('Grounded AI with RAG narrated video lesson')).toBeVisible();
  await page.getByRole('button',{name:'AI engineering',exact:true}).click();
  await expect(page.getByText('Grounding and privacy')).toBeVisible();
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('Recruiter directory searches real fixture fields and filters without contacting or booking anyone',async({page})=>{
  await page.route('**/api/auth/session',r=>r.fulfill({json:{user:{id:'fixture-user',name:'Fixture',email:'fixture@example.invalid'},expires:'2099-01-01T00:00:00Z'}}));
  await page.route('**/api/auth/api-token',r=>r.fulfill({json:{token:'fixture-token'}}));
  await page.route('**/api/v2/recruiter/human-recruiters',r=>r.fulfill({headers,json:{recruiters:[
    {id:'a',name:'Fixture Asha',title:'Backend engineer',company:'Sample One',expertise:['DSA','System Design'],feeInr:300,platformFeeInr:50,totalInr:350},
    {id:'b',name:'Fixture Mira',title:'ML engineer',company:'Sample Two',expertise:['AI'],feeInr:200,platformFeeInr:50,totalInr:250}
  ]}}));
  await page.route('**/api/v2/recruiter/bookings',r=>{if(r.request().method()!=='GET'&&r.request().method()!=='OPTIONS')throw new Error('No booking writes permitted in directory fixture');return r.fulfill({headers,json:{bookings:[]}});});
  await page.goto('/recruiter/book');
  await expect(page.getByText('2 of 2 listed recruiters')).toBeVisible();
  await page.getByLabel('Search recruiters').fill('backend');
  await expect(page.getByText('1 of 2 listed recruiters')).toBeVisible();
  await expect(page.getByText('Fixture Asha',{exact:true})).toBeVisible();
  await expect(page.getByText('Fixture Mira',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Clear filters'}).click();await page.getByLabel('Recruiter specialty').selectOption('AI');
  await expect(page.getByText('Fixture Mira',{exact:true})).toBeVisible();await page.getByRole('button',{name:'Clear filters'}).click();
  await page.getByLabel('Sort recruiters').selectOption('fee-low');
  await expect(page.getByText('Fixture Mira',{exact:true})).toBeVisible();
  await page.getByLabel('Search recruiters').fill('not-listed');
  await expect(page.getByText(/No listed recruiters match these filters/)).toBeVisible();
});
