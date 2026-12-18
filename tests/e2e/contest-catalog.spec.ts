import { expect, test } from '@playwright/test';

test('recruiter booking static CSS hydrates without an error', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/api/auth/session', r => r.fulfill({ json: {} }));
  await page.route('**/api/auth/api-token', r => r.fulfill({ status:401, json:{} }));
  await page.route('http://localhost:4000/**', r => r.fulfill({ headers:{'Access-Control-Allow-Origin':'*'}, json:{ recruiters:[],bookings:[] } }));
  await page.goto('/recruiter/book');
  await expect(page.getByRole('main')).toBeVisible();
  await expect(page.getByRole('heading',{name:/Real Recruiter Sessions/})).toBeVisible();
  const styles = await page.locator('main style').allTextContents();
  expect(styles.filter(css => css.includes('.rm-pay-row > a'))).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('contest creator can filter and queue catalog problems and save appearance settings', async ({ page }) => {
  // Bypass the offline worker only in this mocked catalog reload test.
  await page.addInitScript(() => { Reflect.deleteProperty(Navigator.prototype, 'serviceWorker'); });
  const problem = {id:'2000A',title:'Array sorting',rating:800,tags:['sortings'],solvedCount:1000,url:'https://codeforces.com/problemset/problem/2000/A'};
  await page.route('**/api/auth/session', r => r.fulfill({ json:{user:{name:'Tester',email:'tester@example.test'},expires:'2099-01-01T00:00:00.000Z'} }));
  await page.route('http://localhost:4000/api/v2/problems/catalog?**', r => r.fulfill({ headers:{'Access-Control-Allow-Origin':'*'}, json:{problems:[problem],total:1,nextOffset:null,fetchedAt:'2026-12-17T00:00:00Z',stale:false} }));
  await page.clock.setFixedTime(new Date(2026,7,15,12,0,0));
  await page.goto('/contests/create');
  await expect(page.locator('html')).toHaveAttribute('data-atmosphere','india');
  await page.getByRole('button',{name:/Next: Add Problems/}).click();
  await page.getByRole('link',{name:/2000A · Array sorting/}).waitFor();
  await page.getByLabel('Topic').selectOption('sortings');
  await page.getByRole('button',{name:'Add',exact:true}).click();
  await expect(page.getByText('Selected problems (1)')).toBeVisible();
  await expect(page.getByRole('button',{name:'Added',exact:true})).toBeDisabled();
  await expect(page.getByLabel('Appearance settings',{exact:true})).toHaveCount(0);
  await page.goto('/');
  await page.getByLabel('Appearance settings',{exact:true}).click();
  await page.getByLabel('Color mode').selectOption('light');
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  await page.getByLabel('Adaptive background').uncheck();
  await expect(page.locator('html')).toHaveAttribute('data-atmosphere','neutral');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  await expect(page.locator('html')).toHaveAttribute('data-atmosphere','neutral');
});

for (const rated of [true,false]) {
  test('contest builder sends explicit rated choice '+rated, async ({page})=>{
    const problem = {id:'2000A',title:'Test',rating:800,tags:['sortings'],solvedCount:12,url:'https://codeforces.com/problemset/problem/2000/A'};
    const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,authorization'};
    await page.route('**/api/auth/session',r=>r.fulfill({json:{user:{name:'Test',email:'test@example.test'},expires:'2099-01-01T00:00:00.000Z'}}));
    await page.route('**/api/auth/api-token',r=>r.fulfill({status:401,json:{}}));
    await page.route('**/api/v2/training/set?**',r=>r.fulfill({headers,json:{problems:[problem]}}));
    await page.route('**/api/v2/problems/catalog?**',r=>r.fulfill({headers,json:{problems:[problem],total:1,nextOffset:null,fetchedAt:'2026-12-17'}}));
    await page.route('**/api/v2/contests',r=>r.fulfill({headers,status:r.request().method()==='OPTIONS'?204:400,json:{error:'Fixture stops before publishing'}}));
    await page.goto('/contests/create?set=2000A');
    const flag=page.getByRole('checkbox',{name:'Rated contest'});
    await expect(flag).toBeChecked();
    if (!rated) await flag.uncheck();
    await page.getByRole('button',{name:'Import practice set'}).click();
    await page.getByRole('button',{name:'Review contest'}).click();
    const sent=page.waitForRequest(r=>r.url().endsWith('/api/v2/contests') && r.method()==='POST');
    await page.getByRole('button',{name:'Create contest',exact:true}).click();
    expect((await sent).postDataJSON()).toMatchObject({isRated:rated,catalogProblemIds:['2000A']});
  });
}
