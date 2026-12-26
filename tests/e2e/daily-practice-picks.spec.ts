import {expect,test} from '@playwright/test';

const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,authorization','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
const problems=[
 {id:'hard-1',title:'Graph paths',platform:'Codeforces',difficulty:'Hard',tags:['graphs'],descriptionHtml:'A sufficiently long public problem description.'},
 {id:'hard-2',title:'String patterns',platform:'AtCoder',difficulty:'Hard',tags:['strings']},
 {id:'unknown-1',title:'Unrated challenge',platform:'DivineCode',tags:['arrays']},
];
test.beforeEach(async({page})=>{
 await page.addInitScript(()=>Reflect.deleteProperty(Navigator.prototype,'serviceWorker'));
 await page.route('**/api/auth/session',r=>r.fulfill({json:{user:{id:'fixture',email:'fixture@example.invalid'},expires:'2099-01-01T00:00:00Z'}}));
 await page.route('**/api/auth/api-token',r=>r.fulfill({json:{token:'fixture'}}));
 await page.route('http://localhost:4000/**',r=>r.fulfill({headers,json:{}}));
 await page.route('**/api/v2/ai-dataset',r=>r.fulfill({headers,json:{problems}}));
 await page.route('**/api/v2/mcqs',r=>r.fulfill({headers,json:[]}));
});
test('daily picks have distinct truthful labels and native keyboard links',async({page})=>{
 await page.goto('/practice');
 const picks=page.getByRole('region',{name:'Daily question picks'});
 const links=picks.getByRole('link');
 await expect(links).toHaveCount(3);
 await expect(picks).not.toContainText('Warm-up');
 await expect(picks).not.toContainText('Builder');
 await expect(picks).toContainText('Not rated');
 await expect(picks.getByText('Hard · Imported category')).toHaveCount(2);
 const hrefs=await links.evaluateAll(nodes=>nodes.map(n=>n.getAttribute('href')));
 expect(new Set(hrefs).size).toBe(3);
 await expect(page.getByRole('table').getByRole('link',{name:'Graph paths'})).toHaveAttribute('href','/practice/hard-1');
 await links.first().focus();
 await expect(links.first()).toBeFocused();
 await page.keyboard.press('Enter');
 await expect(page).toHaveURL(new RegExp(hrefs[0]!+'$'));
});
test('daily cards fit a 320px phone without overflowing their grid',async({page})=>{
 await page.setViewportSize({width:320,height:700});
 await page.goto('/practice');
 const picks=page.getByRole('region',{name:'Daily question picks'});
 await expect(picks.getByRole('link')).toHaveCount(3);
 expect(await picks.evaluate(node=>Array.from(node.querySelectorAll('a')).every(a=>{
  const box=a.getBoundingClientRect(),parent=node.getBoundingClientRect();
  return box.left>=parent.left-1&&box.right<=parent.right+1&&box.width<=innerWidth;
 }))).toBe(true);
});
