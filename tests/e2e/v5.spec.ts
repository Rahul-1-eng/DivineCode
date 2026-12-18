import {expect,test} from '@playwright/test';
import {begin,cases,decide,Run,scene} from '../../apps/web/lib/incident';
import {checkResume} from '../../apps/web/lib/resumeCheck';

const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,content-type','Access-Control-Allow-Methods':'GET, POST, PUT, OPTIONS'};
test.beforeEach(async({page})=>{
  await page.addInitScript(()=>Reflect.deleteProperty(Navigator.prototype,'serviceWorker'));
  await page.route('**/api/auth/session',r=>r.fulfill({json:{user:{name:'Reviewer',email:'review@example.test'},expires:'2099-01-01T00:00:00Z'}}));
  await page.route('**/api/auth/api-token',r=>r.fulfill({status:401,json:{}}));
  await page.route('http://localhost:4000/**',r=>r.fulfill({headers,json:[]}));
});

test('each incident has a reachable win and loss with bounded decisions',()=>{
  for(const [i,item] of cases.entries()){
    const visited=new Set<string>();
    function explore(run:Run){
      expect(run.history.length).toBeLessThan(10);
      visited.add(run.node);
      const step=scene(i,run.node);
      if(!step){expect(['won','lost']).toContain(run.node);return;}
      for(const [index] of step[2].entries()){
        const result=decide(i,run,index);
        expect(result.stats.every(x=>x>=0 && x<=100)).toBe(true);
        explore(result);
      }
    }
    explore(begin());
    expect([...visited]).toEqual(expect.arrayContaining([...Object.keys(item.scenes),'won','lost']));
  }
});

test('recover from an incident, replay a loss and keep the badge',async({page})=>{
  await page.goto('/incident-room');
  const act=async(value:RegExp)=>{await page.getByRole('button',{name:value}).click();};
  for(const action of [/Reply to the email/,/Report all affected/,/Save the evidence/,/Share confirmed facts/]){
    await act(action);await act(/Continue/);
  }
  await act(/Check recovery/);
  await expect(page.getByRole('heading',{name:'Incident resolved'})).toBeVisible();
  await act(/Replay/);await act(/Call IT using/);await act(/Continue/);await act(/Leave the setting/);
  await expect(page.getByRole('heading',{name:'Incident unresolved'})).toBeVisible();
  await page.reload();
  await expect(page.getByText('1 / 6')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('appearance dismisses on outside touch, Escape and navigation',async({page})=>{
  await page.goto('/');
  const menu=page.getByLabel('Appearance settings',{exact:true});
  await menu.click();
  await expect(page.getByLabel('Color mode')).toBeVisible();
  await page.locator('body').click({position:{x:10,y:180}});
  await expect(page.getByLabel('Color mode')).toBeHidden();
  await menu.click();await page.keyboard.press('Escape');
  await expect(page.getByLabel('Color mode')).toBeHidden();
  await expect(menu).toBeFocused();
  await page.goto('/project-mentor');
  await expect(menu).toHaveCount(0);
});

test('job comparison stays local and AI review requires fresh consent',async({page})=>{
  expect(checkResume('JavaScript and NoSQL, C++','Java SQL C++').found).toEqual(['C++']);
  let sent=0;
  await page.route('**/api/v2/resume/review',r=>{
    if(r.request().method()==='POST'){
      sent++;expect(Object.keys(r.request().postDataJSON()).sort()).toEqual(['consent','resume']);
    }
    return r.fulfill({headers,json:{total:60,max:130,points:0,categories:[],bonuses:[],deductions:{total:0,reasons:'None'},strengths:['Projects'],improvements:['Add detail']}});
  });
  await page.goto('/resume');
  const input=page.getByRole('textbox',{name:'Résumé text',exact:true});
  await input.fill('Projects. Built a dashboard using JavaScript, React and Python. Added 20 tests.');
  await page.getByLabel(/Job description/).fill('Python, React and Java');
  await expect(page.getByText('Found 2 of 3 recognised terms.')).toBeVisible();
  const button=page.getByRole('button',{name:/Review with Hiring Agent/});
  await expect(button).toBeDisabled();
  expect(sent).toEqual(0);
  await page.getByRole('checkbox').check();
  await button.click();
  await expect(page.getByText(/Practice score · 60/)).toBeVisible();
  await input.fill('Updated text');
  await expect(button).toBeDisabled();expect(sent).toEqual(1);
  await expect(page.getByText(/Practice score · 60/)).toHaveCount(0);
});

test('catalog and project outages offer usable local activities',async({page})=>{
  await page.route('**/api/v2/training/plan',r=>r.abort('failed'));
  await page.goto('/training');
  await page.getByLabel('Warm-up answer').fill('8');
  await page.getByRole('button',{name:'Check answer'}).click();
  await expect(page.getByText(/^Correct\./)).toBeVisible();
  await page.route('**/api/v2/ai/project/plan',r=>r.fulfill({headers,status:502,contentType:'text/html',body:'<html>Proxy offline</html>'}));
  await page.goto('/project-mentor');
  await page.locator('#topic').fill('Checkout');
  await page.getByText('Generate my project plan').click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText('unexpected response');
  await page.getByText('Use an offline workshop').click();
  await expect(page.getByRole('heading',{name:'Starter workshop · Checkout',exact:true})).toBeVisible();
});

test('results use confirmed room standings only',async({page})=>{
  await page.route('**/api/v2/training/results/abc',r=>r.fulfill({headers,status:503,json:{error:'Try again'}}));
  let ready=false;
  await page.route('**/api/v2/contests/abc',r=>r.fulfill({headers,json:{id:'abc',title:'Cup',isRated:true,status:'ENDED',endTime:new Date(),
    resultsReady:ready,viewerMember:{id:'a',isOfficial:true,ratingBefore:1200,ratingAfter:1216},standings:[{memberId:'a',score:921,solved:1,rank:1,penalty:79}]}}));
  await page.goto('/contests/abc/final');
  await expect(page.getByText('Results unavailable')).toBeVisible();
  ready=true;
  await page.getByText('Retry',{exact:true}).click();
  await expect(page.getByText('921',{exact:true})).toBeVisible();
  await expect(page.getByText(/Showing the official final standings/)).toBeVisible();
});
