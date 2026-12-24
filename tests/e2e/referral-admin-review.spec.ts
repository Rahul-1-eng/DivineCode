import {test,expect} from '@playwright/test';
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,content-type','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
const contestId='fixture-review',digest='a'.repeat(64),claim='b'.repeat(64),noShow='c'.repeat(64);
const capability={enabled:true,settlementEnabled:true};
const plan={settled:false,contestId,digest,potentialCoins:5,settlementEnabled:true,candidates:[
 {claimId:claim,eligible:true,reason:'eligible',coins:5,inviteeAttempts:2,referrerAttempts:2},
 {claimId:noShow,eligible:false,reason:'insufficient_unambiguous_attendance',coins:5,inviteeAttempts:0,referrerAttempts:2}
]};
async function fixture(page:any){
 await page.addInitScript(()=>Reflect.deleteProperty(Navigator.prototype,'serviceWorker'));
 await page.route('https://**/*',(r:any)=>r.abort());
 await page.route('**/api/auth/session',(r:any)=>r.fulfill({json:{user:{id:'fixture',name:'Fixture',email:'fixture@example.invalid'},expires:'2099-01-01T00:00:00Z'}}));
 await page.route('**/api/auth/api-token',(r:any)=>r.fulfill({json:{token:'fixture-token'}}));
 await page.route('http://localhost:4000/**',(r:any)=>r.fulfill({headers,json:[]}));
}
test('admin review is read-only until explicit selected campaign confirmation',async({page})=>{
 test.setTimeout(90000);await fixture(page);
 const requests:any[]=[];
 await page.route('**/api/v2/contests/referral/admin/capabilities',r=>r.fulfill({headers,json:capability}));
 await page.route('**/api/v2/contests/'+contestId+'/referral/admin/review',r=>r.fulfill({headers,json:plan}));
 await page.route('**/api/v2/contests/'+contestId+'/referral/admin/settle',r=>{
  if(r.request().method()==='POST')requests.push(r.request().postDataJSON());
  return r.fulfill({headers,json:{settled:true,receipt:{paidCoins:5,paidClaims:1,voidClaims:1,approvedAt:'2027-01-01T00:00:00Z'}}});
 });
 await page.goto('/admin');
 const review=page.getByRole('region',{name:'Referral campaign administration'});
 await expect(review).toBeVisible({timeout:20000});
 await review.getByLabel('Ended pilot contest ID').fill(contestId);
 await review.getByRole('button',{name:'Load read-only review'}).click();
 const eligible=review.getByRole('checkbox',{name:new RegExp(claim)}),ineligible=review.getByRole('checkbox',{name:new RegExp(noShow)});
 await expect(eligible).toBeVisible();await expect(eligible).not.toBeChecked();
 await expect(ineligible).toBeDisabled();
 const confirm=review.getByRole('checkbox',{name:/I reviewed this bounded campaign/}),settle=review.getByRole('button',{name:'Approve campaign settlement'});
 await expect(settle).toBeDisabled();expect(requests).toHaveLength(0);
 await eligible.check();await expect(settle).toBeDisabled();await confirm.check();
 await expect(settle).toBeEnabled();expect(requests).toHaveLength(0);
 await settle.click();
 await expect(review.getByRole('status')).toContainText('5 coins, 1 credited claims, 1 voided claims');
 expect(requests).toEqual([{approval:'approve-reviewed-referral-credits-v1',digest,selectedClaimIds:[claim]}]);
});
test('wallet flag off shows only review, and normal create page never shows admin pilot when disabled',async({page})=>{
 test.setTimeout(90000);await fixture(page);
 let enabled=true;
 await page.route('**/api/v2/contests/referral/admin/capabilities',r=>r.fulfill({headers,json:{enabled,settlementEnabled:false}}));
 await page.route('**/api/v2/contests/'+contestId+'/referral/admin/review',r=>r.fulfill({headers,json:{...plan,settlementEnabled:false}}));
 await page.goto('/admin');
 const review=page.getByRole('region',{name:'Referral campaign administration'});
 await expect(review).toBeVisible({timeout:20000});
 await review.getByLabel('Ended pilot contest ID').fill(contestId);
 await review.getByRole('button',{name:'Load read-only review'}).click();
 await expect(review.getByText('Wallet movement is disabled.')).toBeVisible();
 await expect(review.getByRole('button',{name:'Approve campaign settlement'})).toHaveCount(0);
 enabled=false;
 await page.goto('/contests/create');
 await page.getByRole('button',{name:/Step 3: Review/}).click();
 await expect(page.getByRole('heading',{name:'Final Review'})).toBeVisible();
 await expect(page.getByRole('checkbox',{name:/Approve fixed-policy referral pilot/})).toHaveCount(0);
});
