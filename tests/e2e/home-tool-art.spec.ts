import {expect,test} from '@playwright/test';
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,content-type','Access-Control-Allow-Methods':'GET, POST, PUT, OPTIONS'};
test('guest can explore distinct inline artwork, filter, change theme and favorite a tool',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>Reflect.deleteProperty(Navigator.prototype,'serviceWorker'));
  await page.route('**/api/auth/session',r=>r.fulfill({json:{}}));
  await page.route('**/api/auth/api-token',r=>r.fulfill({status:401,json:{}}));
  await page.route('http://localhost:4000/**',r=>r.fulfill({headers,json:{success:true,contests:[]}}));
  await page.goto('/');
  const directory=page.locator('section[aria-labelledby="explore-title"]');
  const art=directory.locator('[data-tool-art]');
  await expect(art).toHaveCount(19);
  const scenes=await art.evaluateAll(nodes=>nodes.map(el=>el.getAttribute('data-art-scene')));
  expect(new Set(scenes).size).toBe(19);
  for(const item of await art.all()){
    await expect(item.locator('svg')).toBeVisible();
    await expect(item).toHaveAttribute('aria-hidden','true');
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  await directory.getByRole('button',{name:'Career',exact:true}).click();
  await expect(art).toHaveCount(6);
  await directory.getByLabel('Find a tool').fill('resume');
  await expect(art).toHaveCount(1);
  await expect(art.first()).toHaveAttribute('data-tool-art','/resume');
  await expect(directory.getByRole('link',{name:/Résumé review/})).toHaveAttribute('href','/resume');
  await directory.getByRole('button',{name:'Favorite Résumé review'}).click();
  await expect(page.getByRole('navigation',{name:'Your shortcuts'}).getByRole('link',{name:'Résumé review'})).toHaveAttribute('href','/resume');
  await directory.getByLabel('Find a tool').fill('nomatches');
  await directory.getByRole('button',{name:'Clear filters'}).click();
  await expect(art).toHaveCount(19);
  await page.getByLabel('Appearance settings',{exact:true}).click();
  await page.getByLabel('Color mode').selectOption('light');
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  await expect(art.first().locator('svg')).toBeVisible();
  await page.getByLabel('Color mode').selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  expect(errors).toEqual([]);
});
