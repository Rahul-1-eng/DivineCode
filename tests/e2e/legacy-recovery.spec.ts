import {test,expect} from '@playwright/test';
test.use({actionTimeout:20000});
const verify=expect.configure({timeout:20000});
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,content-type','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
const base={id:'legacy-contest',title:'Legacy recovery fixture',status:'RUNNING',startTime:'2020-01-01T00:00:00Z',endTime:'2099-01-01T00:00:00Z',createdById:'creator',viewerMember:{id:'member',userId:'member',isOfficial:true},canManage:false};
const problem={id:'legacy-problem',title:'Print one',customDescription:'No description provided.',platform:'DIVINECODE'};
test.beforeEach(async({page})=>{
 test.setTimeout(90000);
 await page.addInitScript(()=>Reflect.deleteProperty(Navigator.prototype,'serviceWorker'));
 await page.route('**/api/auth/session',r=>r.fulfill({json:{user:{id:'member',email:'member@example.test',name:'Member'},expires:'2099-01-01T00:00:00Z'}}));
 await page.route('**/api/auth/api-token',r=>r.fulfill({json:{token:'fixture-token'}}));
 await page.route('http://localhost:4000/**',r=>r.fulfill({headers,json:[]}));
 await page.route('**/api/v2/profile/me',r=>r.fulfill({headers,json:{role:'USER'}}));
});
test('legacy submit blocks invalid and unapproved entries, handles retry, and submits a verified language once',async({page})=>{
 let posts=0,fail=true,approved=false;
 await page.route(/\/api\/v2\/contests\/legacy-contest(?:\?.*)?$/,r=>r.fulfill({headers,status:fail?503:200,json:fail?{error:'Fixture API unavailable'}:{...base,viewerMember:{...base.viewerMember,isOfficial:approved},problems:[problem]}}));
 await page.route('**/api/v2/problems/legacy-problem/redirect',r=>r.fulfill({headers,json:{id:'legacy-problem',customDescription:'<p>Print exactly one using your chosen language.</p>',imageUrl:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII='}}));
 await page.route('**/api/v2/contests/legacy-contest/submissions',r=>{
  if(r.request().method()==='OPTIONS')return r.fulfill({headers});
  posts++;expect(r.request().headers().authorization).toBe('Bearer fixture-token');
  expect(r.request().postDataJSON()).toMatchObject({language:'python',code:'print(1)',contestProblemId:'legacy-problem'});
  return r.fulfill({headers,status:201,json:{id:'legacy-receipt',queued:false}});
 });
 await page.route('**/api/v2/submissions/legacy-receipt/judge?wait=true',r=>{
  if(r.request().method()==='OPTIONS')return r.fulfill({headers});
  return r.fulfill({headers,status:202,json:{submission:{id:'legacy-receipt',status:'RUNNING',verdict:'PENDING'}}});
 });
 await page.goto('/submit');await verify(page.getByRole('heading',{name:'Select a contest problem'})).toBeVisible();await verify(page.getByRole('button',{name:'Submit response'})).toHaveCount(0);
 await page.goto('/submit?contestId=legacy-contest&problemId=legacy-problem');await verify(page.getByRole('heading',{name:'Problem unavailable'})).toBeVisible();
 fail=false;await page.getByRole('button',{name:'Try again'}).click();
 await verify(page.getByText('Your registration is awaiting approval.')).toBeVisible();await verify(page.getByRole('button',{name:'Submit response'})).toBeDisabled();expect(posts).toBe(0);
 approved=true;await page.reload();
 await verify(page.getByText('Print exactly one using your chosen language.')).toBeVisible();
 await verify(page.getByText('Author-provided problem illustration')).toBeVisible();
 await page.getByLabel('Submission language').selectOption('python');await page.getByLabel('Submission code').fill('print(1)');
 await page.getByRole('button',{name:'Submit response'}).click();
 await verify(page.getByRole('region',{name:'Submission recovery'})).toContainText('SERVER RECEIVED');
 await page.reload();await verify(page.getByRole('region',{name:'Submission recovery'})).toContainText('legacy-receipt');expect(posts).toBe(1);
});
test('external problems link only to an official judge and never invoke internal submission or proxy',async({page})=>{
 let calls=0;await page.route(/\/api\/v2\/contests\/legacy-contest(?:\?.*)?$/,r=>r.fulfill({headers,json:{...base,viewerMember:null,problems:[{...problem,requiresRedirect:true,externalUrl:'https://codeforces.com/problemset/problem/100/A'}]}}));
 await page.route('**/api/v2/contests/legacy-contest/submissions',r=>{calls++;return r.fulfill({headers,json:{}})});
 await page.route('**/api/v2/proxy/problem?*',r=>{calls++;return r.fulfill({headers,json:{}})});
 await page.goto('/submit?contestId=legacy-contest&problemId=legacy-problem');
 await verify(page.getByRole('link',{name:'Open official judge'})).toHaveAttribute('href','https://codeforces.com/problemset/problem/100/A');
 await verify(page.getByRole('button',{name:'Submit response'})).toHaveCount(0);expect(calls).toBe(0);
});
test('leaderboard and interview recover from HTTP failure and distinguish genuine empty states',async({page})=>{
 let fail=true;
 await page.route('**/api/v2/leaderboard',r=>r.fulfill({headers,status:fail?503:200,json:fail?{error:'Fixture unavailable'}:[]}));
 await page.route('**/api/v2/interview/tracks',r=>r.fulfill({headers,json:[]}));
 let interviewFail=true;
 await page.route('**/api/v2/interview/questions',r=>r.fulfill({headers,status:interviewFail?503:200,json:interviewFail?{error:'Fixture curriculum unavailable'}:[]}));
 await page.route('**/api/v2/interview/progress',r=>r.fulfill({headers,json:[]}));
 await page.goto('/leaderboard');await verify(page.getByRole('heading',{name:'Standings unavailable'})).toBeVisible();fail=false;
 await page.getByRole('button',{name:'Try again'}).click();await verify(page.getByText('No coders have joined the arena yet.')).toBeVisible();
 await page.goto('/interview');await verify(page.getByRole('heading',{name:'Curriculum unavailable'})).toBeVisible();interviewFail=false;
 await page.getByRole('button',{name:'Try again'}).click();await verify(page.getByText('No interview questions have been published yet.')).toBeVisible();
});
test('connection diagnostics distinguish supported API contract from provider readiness',async({page})=>{
 const features=['training','project','resume','results','interview','incident','practice-grading','home-summary'];let compatible=true;
 await page.route('**/api/v2/release',r=>r.fulfill({headers,json:{app:'DivineCode',contract:compatible?7:6,revision:'11111111',features}}));
 await page.route('**/health',r=>r.fulfill({headers,json:{status:'ok'}}));
 await page.route('**/api/v2/recruiter/entitlement',r=>r.fulfill({headers,json:{success:true,phoneVerified:true}}));
 await page.goto('/status');await verify(page.getByText(/Compatible · 11111111/)).toBeVisible();await verify(page.getByText(/Execution provider \/ official judge not tested/)).toBeVisible();
 compatible=false;await page.getByRole('button',{name:'Check again'}).click();await verify(page.getByText(/API contract mismatch/)).toBeVisible();
});
