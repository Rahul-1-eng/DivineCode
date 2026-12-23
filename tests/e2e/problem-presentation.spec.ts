import {test,expect} from '@playwright/test';

const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,content-type','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
const original='https://codeforces.com/problemset/problem/2128/A';
const diagram='https://espresso.codeforces.com/fixture-diagram.png';
test.beforeEach(async({page})=>{
 await page.addInitScript(()=>Reflect.deleteProperty(Navigator.prototype,'serviceWorker'));
 await page.route('**/api/auth/session',r=>r.fulfill({json:{user:{id:'fixture',name:'Fixture',email:'f@example.invalid'},expires:'2099-01-01T00:00:00Z'}}));
 await page.route('**/api/auth/api-token',r=>r.fulfill({json:{token:'fixture-token'}}));
 await page.route('http://localhost:4000/**',r=>r.fulfill({headers,json:[]}));
});
test('failed official diagram becomes a readable source card, while samples and editor remain',async({page})=>{
 await page.route('**/api/v2/problems/diagram/redirect',r=>r.fulfill({headers,json:{id:'diagram',title:'Statement with illustration',platform:'CODEFORCES',externalUrl:original,customDescription:'<p>You are given an array of integers.</p><img src="'+diagram+'" alt="Four official example values" referrerpolicy="no-referrer">',customTestCases:[{input:'1 2 3',expectedOutput:'6',isPublic:true}]}}));
 await page.route(diagram,r=>r.fulfill({status:403,body:'image unavailable'}));
 await page.goto('/practice/diagram');
 await expect(page.getByRole('heading',{name:'Statement with illustration'})).toBeVisible();
 await expect(page.getByText('Illustration unavailable',{exact:true})).toBeVisible();
 await expect(page.getByText('Four official example values')).toBeVisible();
 await expect(page.getByRole('link',{name:'View illustration in original statement ↗'})).toHaveAttribute('href',original);
 await expect(page.getByRole('link',{name:'Open original problem ↗'})).toHaveCount(1);
 await expect(page.locator('img[src="'+diagram+'"]')).toHaveCount(0);
 await expect(page.getByRole('region',{name:'Public sample tests'})).toBeVisible();
});
test('concept visualization is labeled generic, and unknown source data does not invent a diagram',async({page})=>{
 await page.route('**/api/v2/problems/concept/redirect',r=>r.fulfill({headers,json:{id:'concept',title:'Array statement',customDescription:'<p>You are given an array of integers.</p>',customTestCases:[]}}));
 await page.route('**/api/v2/problems/unknown/redirect',r=>r.fulfill({headers,json:{id:'unknown',title:'Mystery exercise',platform:'CODEFORCES',externalUrl:original,customDescription:'',customTestCases:[]}}));
 await page.goto('/practice/concept');
 await expect(page.getByRole('img',{name:'Example array, four elements in order: 7, 2, 5, 1'})).toBeVisible();
 await expect(page.getByText(/not the problem’s input/)).toBeVisible();
 await page.goto('/practice/unknown');
 await expect(page.getByRole('heading',{name:'Native statement unavailable'})).toBeVisible();
 await expect(page.getByRole('img',{name:/Example array/})).toHaveCount(0);
 await expect(page.getByRole('link',{name:'Open original problem ↗'})).toHaveCount(1);
 await expect(page.locator('iframe[src*="codeforces.com"]')).toHaveCount(0);
});
test('rated contest workspace keeps one original link but withholds walkthroughs',async({page})=>{
 const contest={id:'visual-test',title:'Rated visual fixture',startTime:'2026-01-01T00:00:00Z',endTime:'2099-01-01T00:00:00Z',durationMinutes:90,status:'RUNNING',isRated:true,viewerMember:{id:'member',isOfficial:true},problems:[{id:'external-visual',label:'A',titleSnapshot:'External rated problem',externalUrl:original,platform:'CODEFORCES',videoUrl:'https://youtu.be/abcdefghijk',customDescription:'No description available for this problem.',customTestCases:[]}]};
 await page.route(/\/api\/v2\/contests\/visual-test(?:\?.*)?$/,r=>r.fulfill({headers,json:contest}));
 await page.route('**/api/v2/problems/external-visual/redirect',r=>r.fulfill({headers,json:{id:'external-visual',type:'EXTERNAL',externalUrl:original,customDescription:''}}));
 await page.goto('/contests/visual-test/problems/external-visual');
 await expect(page.getByRole('heading',{name:'Native statement unavailable'})).toBeVisible();
 await expect(page.getByRole('link',{name:'Open original problem ↗'})).toHaveCount(1);
 await expect(page.getByText('Walkthroughs are available after this rated contest.')).toBeVisible();
 await expect(page.getByRole('button',{name:'Play linked video'})).toHaveCount(0);
 await expect(page.locator('iframe[src*="youtube"]')).toHaveCount(0);
});
