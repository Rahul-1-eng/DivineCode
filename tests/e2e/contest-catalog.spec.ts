import { expect, test } from '@playwright/test';

test('recruiter booking static CSS hydrates without an error', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/api/auth/session', r => r.fulfill({ json: {} }));
  await page.route('**/api/auth/api-token', r => r.fulfill({ status:401, json:{} }));
  await page.route('http://localhost:4000/**', r => r.fulfill({ headers:{'Access-Control-Allow-Origin':'*'}, json:{ recruiters:[],bookings:[] } }));
  await page.goto('/recruiter/book');
  await expect(page.getByRole('main')).toBeVisible();
  await expect(page.locator('style').filter({ hasText: '.rm-pay-row > a' })).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('contest creator can filter and queue catalog problems and save appearance settings', async ({ page }) => {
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
  await page.getByText('Appearance',{exact:true}).click();
  await page.getByLabel('Color mode').selectOption('light');
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  await page.getByLabel('Adaptive background').uncheck();
  await expect(page.locator('html')).toHaveAttribute('data-atmosphere','neutral');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  await expect(page.locator('html')).toHaveAttribute('data-atmosphere','neutral');
});
