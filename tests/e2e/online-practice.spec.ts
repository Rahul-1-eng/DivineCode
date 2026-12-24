import {test,expect} from '@playwright/test';
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,authorization','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
test('explicit consent for each external run; changing source invalidates consent, results stay ungraded',async({page})=>{
  await page.addInitScript(()=>Reflect.deleteProperty(Navigator.prototype,'serviceWorker'));
  // Fixtures only: block real Internet calls, no account or compiler service.
  await page.route('https://**/*',r=>r.abort());
  await page.route('**/api/auth/session',r=>r.fulfill({json:{user:{id:'fixture',name:'Fixture',email:'fixture@example.invalid'},expires:'2099-01-01T00:00:00Z'}}));
  await page.route('**/api/auth/api-token',r=>r.fulfill({json:{token:'fixture-token'}}));
  await page.route('http://localhost:4000/**',r=>r.fulfill({headers,json:{}}));
  let calls:unknown[]=[];
  await page.route('**/api/v2/submissions/online-practice',r=>{
    if(r.request().method()==='OPTIONS')return r.fulfill({headers,status:204});
    if(r.request().method()==='GET')return r.fulfill({headers,json:{enabled:true}});
    calls.push(r.request().postDataJSON());
    return r.fulfill({headers,json:{provider:'OnlineCompiler.io',judged:false,compiler:'python-3.14',status:'completed',stdout:'42\n',stderr:'fixture warning',exitCode:0,signal:null,truncated:true}});
  });
  await page.goto('/judge');
  const source=page.getByRole('textbox',{name:'Source code'});
  await page.getByLabel('Language',{exact:true}).selectOption('python');
  await source.fill('print(1)');
  await page.getByText('Optional external practice runner · ungraded',{exact:true}).click();
  await expect(page.getByText(/365 days/)).toBeVisible();
  const consent=page.getByRole('checkbox',{name:/I consent to sending/});
  const run=page.getByRole('button',{name:'Run externally (ungraded)'});
  await expect(run).toBeDisabled();
  await consent.check();await expect(run).toBeEnabled();
  await source.fill('print(42)');await expect(consent).not.toBeChecked();await expect(run).toBeDisabled();
  await page.getByRole('textbox',{name:'External practice input'}).fill('fixture only');
  await consent.check();await run.click();
  await expect(page.getByText('Ungraded external result',{exact:true})).toBeVisible();
  await expect(page.getByText('Provider output was truncated; not a complete execution record.')).toBeVisible();
  await expect(page.getByText('fixture warning',{exact:true})).toBeVisible();
  await expect(consent).not.toBeChecked();await expect(run).toBeDisabled();
  expect(calls).toEqual([{code:'print(42)',language:'python',stdin:'fixture only',consent:'onlinecompiler-practice-retention-v1'}]);
  await expect(page.getByRole('button',{name:/Run All Tests/})).toBeVisible();
  await source.fill('print(99)');await expect(page.getByText('Ungraded external result',{exact:true})).toHaveCount(0);
});
