import {expect,test} from '@playwright/test';
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,content-type','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
const fixture={id:'fixture-contest',title:'Fixture contest',startTime:'2026-01-01T00:00:00Z',endTime:'2099-01-01T00:00:00Z',durationMinutes:60,status:'RUNNING',viewerMember:{id:'member',isOfficial:true},problems:[{id:'fixture-problem',label:'A',titleSnapshot:'Fixture question',title:'Fixture question',isMCQ:true,interviewQuestionId:'mcq',mcqTimeLimitSeconds:0,mcqData:{prompt:'Pick one',options:['First answer','Second answer']},interviewQuestion:{prompt:'Pick one',options:['First answer','Second answer']}}]};
test.beforeEach(async({page})=>{
 await page.addInitScript(()=>Reflect.deleteProperty(Navigator.prototype,'serviceWorker'));
 await page.route('**/api/auth/session',r=>r.fulfill({json:{user:{id:'owner',email:'owner@example.invalid',name:'Fixture'},expires:'2099-01-01T00:00:00Z'}}));
 await page.route('**/api/auth/api-token',r=>r.fulfill({json:{token:'fixture-token'}}));
 await page.route('http://localhost:4000/**',r=>r.fulfill({headers,json:{}}));
 await page.route(/\/api\/v2\/contests\/fixture-contest(?:\?.*)?$/,r=>r.fulfill({headers,json:fixture}));
 await page.route('**/api/v2/problems/fixture-problem/redirect',r=>r.fulfill({headers,json:{type:'MCQ',mcqData:fixture.problems[0].mcqData}}));
});
test('pending verdict remains recoverable after reload; never resubmits code',async({page})=>{
 let posts=0,checks=0;
 await page.route('**/api/v2/contests/fixture-contest/submissions',r=>{if(r.request().method()==='OPTIONS')return r.fulfill({headers});posts++;return r.fulfill({headers,status:201,json:{id:'receipt-1',queued:false}});});
 await page.route('**/api/v2/submissions/receipt-1/judge?wait=true',r=>r.fulfill({headers,status:202,json:{submission:{id:'receipt-1',status:'RUNNING',verdict:'PENDING'}}}));
 await page.route('**/api/v2/submissions/receipt-1/receipt',r=>{if(r.request().method()==='OPTIONS')return r.fulfill({headers});checks++;return r.fulfill({headers,json:{submission:{id:'receipt-1',contestId:'fixture-contest',contestProblemId:'fixture-problem',status:'FINISHED',verdict:'ACCEPTED'}}});});
 const url='/contests/fixture-contest/problems/fixture-problem';await page.goto(url);
 await page.getByRole('button',{name:'First answer'}).click(); await page.getByRole('button',{name:'Confirm Answer'}).click();
 await expect(page.getByRole('heading',{name:'Result pending'})).toBeVisible();await page.getByRole('button',{name:'Dismiss',exact:true}).click();
 await expect(page.getByRole('region',{name:'Submission recovery'})).toContainText('SERVER RECEIVED');
 await page.reload();
 const panel=page.getByRole('region',{name:'Submission recovery'});await expect(panel).toContainText('receipt-1');
 await expect(page.getByRole('button',{name:'Confirm Answer'})).toBeDisabled();
 await panel.getByRole('button',{name:'Check submission status'}).click();
 await expect(panel).toContainText('ACCEPTED');await expect(panel).toContainText('FINAL VERDICT');
 expect(posts).toBe(1);expect(checks).toBe(1);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
test('unconfirmed network delivery never fabricates a receipt and blocks repeat',async({page})=>{
 let posts=0;
 await page.route('**/api/v2/contests/fixture-contest/submissions',r=>{if(r.request().method()==='OPTIONS')return r.fulfill({headers});posts++;return r.abort();});
 await page.goto('/submit?contestId=fixture-contest&problemId=fixture-problem');
 await page.getByRole('button',{name:'First answer'}).click();await page.getByRole('button',{name:'Submit Response'}).click();
 const panel=page.getByRole('region',{name:'Submission recovery'});await expect(panel).toContainText('NOT CONFIRMED');
 await page.reload();await expect(panel).toContainText('NOT CONFIRMED');await expect(page.getByRole('button',{name:'Submit Response'})).toBeDisabled();
 await expect(panel.getByRole('button',{name:'Check submission status'})).toHaveCount(0);
 await panel.getByRole('button',{name:'Allow a new attempt'}).click();await expect(panel).toContainText('previous attempt could still be judged');
 await panel.getByRole('button',{name:'Cancel'}).click();await expect(page.getByRole('button',{name:'Submit Response'})).toBeDisabled();
 expect(posts).toBe(1);
});
