import {expect,test} from '@playwright/test';

const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,content-type','Access-Control-Allow-Methods':'GET, POST, PUT, OPTIONS'};
test.beforeEach(async({page})=>{
  await page.addInitScript(()=>Reflect.deleteProperty(Navigator.prototype,'serviceWorker'));
  await page.route('**/api/auth/session',r=>r.fulfill({json:{user:{name:'Demo',email:'demo@example.test'},expires:'2099-10-01T00:00:00Z'}}));
  await page.route('**/api/auth/api-token',r=>r.fulfill({status:401,json:{}}));
  await page.route('http://localhost:4000/**',r=>r.fulfill({headers,json:[]}));
});

test('member sees estimated Elo, explores a different finish and respects a freeze',async({page})=>{
  const viewerMember={id:'one',isOfficial:true,role:'PARTICIPANT',displayName:'Demo'};
  const contest={id:'test',title:'Practice round',status:'RUNNING',type:'SOLO',startTime:new Date(Date.now()-60000),endTime:new Date(Date.now()+3600000),
    durationMinutes:61,isRated:true,viewerMember,members:[viewerMember],participants:[viewerMember],problems:[],standings:[],teams:[]};
  await page.route('**/api/v2/contests/test',r=>r.fulfill({headers,json:contest}));
  let frozen=false;
  await page.route('**/api/v2/competition/test/live-rating',r=>r.fulfill({headers,json:frozen?{state:'frozen'}:{
    state:'live',before:1200,after:1216,delta:16,rank:1,curve:[16,-16],community:false,opponents:1,wins:1,draws:0,expected:.5,asOf:new Date()
  }}));
  await page.goto('/contests/test');
  const card=page.getByRole('region',{name:'Live rating'});
  await expect(card).toContainText('1200 → 1216');
  await card.locator('summary').click();
  await card.getByRole('slider').press('End');
  await expect(card).toContainText('1184 (-16)');
  frozen=true;
  await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  await expect(page.getByText(/Predictions resume when/)).toBeVisible();
  await expect(card).toHaveCount(0);
});

test('club creation shows an invite and community standing',async({page})=>{
  const club={id:'one',name:'Logic Club',campus:'University',_count:{members:1},members:[{user:{username:'Demo',communityRating:1200}}],
    challenges:[],manager:true,invite:'DEMO-INVITE'};
  let created=false;
  await page.route('**/api/v2/learning/clubs',r=>{
    if(r.request().method()==='POST'){
      expect(r.request().postDataJSON()).toEqual({name:club.name,campus:club.campus});
      created=true;
      return r.fulfill({headers,json:{id:club.id}});
    }
    return r.fulfill({headers,json:{clubs:created?[club]:[]}});
  });
  await page.route('**/api/v2/learning/clubs/one',r=>r.fulfill({headers,json:club}));
  await page.goto('/clubs');
  await page.getByLabel('Club name').fill(club.name);
  await page.getByLabel('College or community').fill(club.campus);
  await page.getByRole('button',{name:'Create private club'}).click();
  await expect(page.getByRole('heading',{name:club.name})).toBeVisible();
  await page.getByText('Invite members').click();
  await expect(page.getByLabel('Invite code',{exact:true})).toHaveValue(club.invite);
  await expect(page.getByText('1. Demo')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('practice coach and landscape selection',async({page})=>{
  await page.goto('/training');
  await page.getByText(/Practice coach ·/).click();
  await page.getByRole('button',{name:'Drona',exact:true}).click();
  await expect(page.getByText(/write a brute force solution/)).toBeVisible();
  await page.goto('/');
  await page.getByLabel('Appearance settings',{exact:true}).click();
  await page.getByLabel('Landscape').selectOption('rain');
  await expect(page.locator('html')).toHaveAttribute('data-atmosphere','rain');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-atmosphere','rain');
});

test('mentor plays project-specific chapters and advances to the final check',async({page})=>{
  const plan={title:'A reading list',outcome:'Organize your books',explanation:'Build a list.',analogy:'A virtual shelf',prerequisites:[],pitfalls:[],
    architecture:[{name:'Library',responsibility:'Store your books'}],milestones:[{title:'Save a title',steps:['Enter a book'],explanation:'Use an input',
      check:'Find your book after a refresh',exercise:'Write a form',videoSearch:'HTML forms'}]};
  await page.route('**/api/v2/ai/project/plan',r=>r.fulfill({headers,json:{plan}}));
  await page.goto('/project-mentor');
  await page.locator('#topic').fill('Build a list of books');
  await page.getByText('Generate my project plan').click();
  const region=page.getByRole('region',{name:'Project walkthrough'});
  await region.getByText('Play overview').click();
  await expect(region.getByText('Pause')).toBeVisible();
  await region.getByRole('slider').press('End');
  await expect(region).toContainText('Find your book after a refresh');
  await expect(region.getByText('Play overview')).toBeVisible();
});

test('final scorecard replays personal attempts without changing the result',async({page})=>{
  await page.route('**/api/v2/training/results/test',r=>r.fulfill({headers,json:{
    contestName:'Practice round',date:new Date(),ratingBefore:1200,ratingAfter:1216,communityRated:true,ratingStatus:'rated',rank:1,
    solved:1,score:946,penalty:54,coins:230,missed:[],replay:[{minute:1,label:'A',verdict:'WRONG_ANSWER'},{minute:4,label:'A',verdict:'ACCEPTED'}]
  }}));
  await page.goto('/contests/test/final');
  await expect(page.getByText('Community rating',{exact:true})).toBeVisible();
  await expect(page.getByText(/A · accepted/)).toBeVisible();
  await page.getByLabel('Submission number').press('Home');
  await expect(page.getByText(/A · wrong answer/)).toBeVisible();
  await expect(page.getByText('946',{exact:true})).toBeVisible();
});
