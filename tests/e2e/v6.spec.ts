import {expect,test} from '@playwright/test';

const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,content-type','Access-Control-Allow-Methods':'GET, POST, PUT, OPTIONS'};
test.beforeEach(async({page})=>{
  await page.addInitScript(()=>Reflect.deleteProperty(Navigator.prototype,'serviceWorker'));
  await page.route('**/api/auth/session',r=>r.fulfill({json:{user:{name:'Member',email:'member@example.test'},expires:'2099-01-01T00:00:00Z'}}));
  await page.route('**/api/auth/api-token',r=>r.fulfill({status:401,json:{}}));
  await page.route('http://localhost:4000/**',r=>r.fulfill({headers,json:[]}));
});

test('filter tools, reset and open an offline keyboard shortcut',async({page})=>{
  await page.goto('/');
  await page.getByRole('button',{name:'Career',exact:true}).click();
  await page.getByLabel('Find a tool').fill('resume');
  await expect(page.getByRole('link',{name:/Résumé review/})).toBeVisible();
  await page.getByLabel('Find a tool').fill('nomatches');
  await page.getByRole('button',{name:'Clear filters'}).click();
  await expect(page.getByRole('link',{name:/Incident room/})).toBeVisible();
  await page.keyboard.press('Control+k');
  await page.getByLabel('Search DivineCode').fill('status');
  await page.getByLabel('Search DivineCode').press('Enter');
  await expect(page).toHaveURL(/\/status$/);
});

test('a route 404 links to diagnostics and does not assert a specific server version',async({page})=>{
  await page.route('**/api/v2/training/plan',r=>r.fulfill({headers,status:404,contentType:'text/html',body:'Cannot POST'}));
  await page.goto('/training');
  await expect(page.getByRole('main').getByRole('alert').first()).toContainText('404');
  await expect(page.getByRole('link',{name:/Check connection/})).toHaveAttribute('href','/status');
  await page.route('**/api/v2/release',r=>r.fulfill({headers,status:404,json:{}}));
  await page.goto('/status');
  await expect(page.getByText(/Route missing/)).toBeVisible();
  await page.route('**/api/v2/release',r=>r.fulfill({headers,json:{contract:7,app:'DivineCode',revision:'abcd1234',features:['training','project','resume','results','interview','incident','practice-grading','home-summary']}}));
  await page.getByRole('button',{name:'Check again'}).click();
  await expect(page.getByText(/Compatible · abcd1234/)).toBeVisible();
});

test('regular member can verify, see a credited balance and reach the interview launch',async({page})=>{
  let verified=false;
  await page.route('**/api/v2/recruiter/entitlement',r=>r.fulfill({headers,json:{success:true,isAdmin:false,guest:false,
    starterCoins:verified?0:300,coins:verified?300:0,phoneVerified:verified,otpChannel:'SMS',otpRequired:true,sessionCostToday:100}}));
  await page.route('**/api/v2/recruiter/phone/request-otp',r=>r.fulfill({headers,json:{success:true,channel:'SMS'}}));
  await page.route('**/api/v2/recruiter/phone/verify-otp',r=>{
    if(r.request().method()==='POST') verified=true;
    return r.fulfill({headers,json:{success:true,credited:300}});
  });
  await page.goto('/recruiter');
  await page.getByRole('button',{name:/Set up interview/}).click();
  await page.getByRole('button',{name:/Skills and résumé/}).click();
  const start=page.getByRole('button',{name:/Start interview/});
  await expect(start).toBeDisabled();
  await page.getByLabel('Mobile number (+91)').fill('9876543210');
  await page.getByRole('button',{name:'Send OTP'}).click();
  await page.getByLabel('SMS code').fill('684521');
  await page.getByRole('button',{name:/Verify/}).click();
  await expect(start).toBeEnabled();
  await expect(page.getByLabel('Mobile number (+91)')).toHaveCount(0);
});
test('incident team voting stays separate from a solo attempt',async({page})=>{
  const room={scenario:0,players:2,cast:0,seat:1,code:'a'.repeat(32),counts:[0,0,0],version:1,run:{node:'start',history:[],stats:[65,80,65]},vote:null as number|null};
  await page.route('**/api/v2/incidents',r=>{
    if(r.request().method()==='POST'&&r.request().postDataJSON().action==='vote'){
      room.cast=1;room.vote=1;room.counts=[0,1,0];room.version++;
    }
    return r.fulfill({headers,json:room});
  });
  await page.goto('/incident-room');
  await page.getByRole('button',{name:/Read field note/}).click();
  await expect(page.getByText(/We didn’t ask staff/)).toBeVisible();
  await page.getByRole('button',{name:/Play with a team/}).click();
  await page.getByRole('button',{name:'Create team drill'}).click();
  await expect(page.getByLabel('Team code')).toHaveValue(room.code);
  await page.getByRole('button',{name:/Call IT using/}).click();
  await expect(page.getByText(/1 of 2 voted/)).toBeVisible();
  await page.getByRole('button',{name:'Leave team'}).click();
  await expect(page.getByText('Solo drill')).toBeVisible();
});
