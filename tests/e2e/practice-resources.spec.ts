import {test,expect} from '@playwright/test';
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,content-type','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
test('external statements safely fall back, custom checks work, video discovery is lazy and valid',async({page})=>{
  await page.addInitScript(()=>Reflect.deleteProperty(Navigator.prototype,'serviceWorker'));
  await page.route('**/api/auth/session',r=>r.fulfill({json:{user:{id:'fixture',name:'Fixture',email:'f@example.invalid'},expires:'2099-01-01T00:00:00Z'}}));
  await page.route('**/api/auth/api-token',r=>r.fulfill({json:{token:'fixture-token'}}));
  await page.route('http://localhost:4000/**',r=>r.fulfill({headers,json:[]}));
  const source='https://codeforces.com/problemset/problem/2128/A';
  await page.route('**/api/v2/problems/external-demo/redirect',r=>r.fulfill({headers,json:{id:'external-demo',title:'Recycling Center',platform:'CODEFORCES',externalUrl:source,customDescription:'',customTestCases:[]}}));
  await page.route('**/api/v2/submissions/execute-raw',r=>r.fulfill({headers,json:{verdict:'EXECUTED',stdout:'42\n'}}));
  let searchCalls=0;
  await page.route('https://i.ytimg.com/**',r=>r.fulfill({status:404,body:'not available'}));
  await page.route('**/api/v2/proxy/youtube-search?*',r=>{searchCalls++;expect(new URL(r.request().url()).searchParams.get('q')).toContain('Codeforces 2128A Recycling Center');return r.fulfill({headers,json:{videos:[{videoId:'abcdefghijk',title:'Example walkthrough',thumbnailUrl:'https://i.ytimg.com/vi/abcdefghijk/mqdefault.jpg',channelTitle:'Fixture Channel',publishedAt:'2026-12-21T00:00:00Z'},{videoId:'invalid/id',title:'Bad result'}]}});});
  await page.route('https://www.youtube-nocookie.com/embed/**',r=>r.fulfill({contentType:'text/html',body:'<p>Mock player</p>'}));
  await page.goto('/practice/external-demo');
  await expect(page.getByRole('heading',{name:'Recycling Center'})).toBeVisible();
  await expect(page.getByText('Native statement unavailable')).toBeVisible();
  await expect(page.getByRole('link',{name:/Open original problem/})).toHaveAttribute('href',source);
  await expect(page.locator('iframe[src*="codeforces.com"]')).toHaveCount(0);
  expect(searchCalls).toBe(0);
  await page.getByLabel('Expected output (optional)').fill('42');await page.getByRole('button',{name:/Run Code/}).click();
  await expect(page.getByText(/Custom output matches your expectation/)).toBeVisible();
  await page.getByRole('button',{name:'Find walkthroughs'}).click();
  await expect(page.getByText('Example walkthrough',{exact:true})).toBeVisible();
  await expect(page.getByText('Bad result')).toHaveCount(0);
  await expect(page.getByText('Fixture Channel · 2026-12-21')).toBeVisible();
  await expect(page.getByText('Video preview unavailable')).toBeVisible();
  await expect(page.getByRole('link',{name:/Open on YouTube/})).toHaveAttribute('href','https://www.youtube.com/watch?v=abcdefghijk');
  await page.getByRole('button',{name:'Play video here'}).click();
  await expect(page.locator('iframe[title="Example walkthrough"]')).toHaveAttribute('src','https://www.youtube-nocookie.com/embed/abcdefghijk');
  expect(searchCalls).toBe(1);
});
test('community videos require a play click, filter and retain valid ownership',async({page})=>{
 await page.addInitScript(()=>Reflect.deleteProperty(Navigator.prototype,'serviceWorker'));
 await page.route('**/api/auth/session',r=>r.fulfill({json:{user:{id:'a',name:'Fixture',email:'f@example.invalid'},expires:'2099-01-01T00:00:00Z'}}));
 await page.route('**/api/auth/api-token',r=>r.fulfill({json:{token:'fixture-token'}}));
 await page.route('http://localhost:4000/**',r=>r.fulfill({headers,json:{rooms:[]}}));
 await page.route('**/api/v2/community/problems',r=>r.fulfill({headers,json:[
  {id:'a',title:'Graph BFS',description:'Graphs',videoUrl:'https://youtu.be/abcdefghijk',authorId:'a',author:{id:'a',name:'Fixture'},createdAt:'2026-12-23',approved:true,visibility:'PUBLIC'},
  {id:'b',title:'Cache queue',description:'Backend',videoUrl:'https://example.com/tutorial',authorId:'b',author:{id:'b',name:'Other'},createdAt:'2026-12-22',approved:true,visibility:'PUBLIC'}
 ]}));
 await page.route('https://www.youtube-nocookie.com/embed/**',r=>r.fulfill({contentType:'text/html',body:'<p>Mock player</p>'}));
 await page.route('https://i.ytimg.com/**',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 9"><rect width="16" height="9" fill="blue"/></svg>'}));
 await page.route('**/api/v2/proxy/youtube-search?*',r=>{expect(new URL(r.request().url()).searchParams.get('sort')).toBe('recent');return r.fulfill({headers,json:{videos:[{videoId:'abcdefghijk',title:'Fresh DSA',channelTitle:'Fixture Channel',publishedAt:'2026-12-21T00:00:00Z'}]}});});
 await page.goto('/community');
 await expect(page.getByRole('heading',{name:'Graph BFS'})).toBeVisible();
 await expect(page.locator('iframe')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'✏️ Edit'})).toHaveCount(1);
 await expect(page.locator('img[src="https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg"]')).toBeVisible();
 await page.getByRole('button',{name:'Discover recent videos'}).click();
 await expect(page.getByText('Fresh DSA',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Close discovery'}).click();
 await page.getByRole('button',{name:'Play Graph BFS'}).click();
 await expect(page.locator('iframe')).toHaveCount(1);
 await page.getByLabel('Search tutorials').fill('Cache');
 await expect(page.getByRole('heading',{name:'Cache queue'})).toBeVisible();
 await expect(page.locator('iframe')).toHaveCount(0);
 await expect(page.getByRole('link',{name:'Open video source ↗'})).toHaveAttribute('href','https://example.com/tutorial');
});
