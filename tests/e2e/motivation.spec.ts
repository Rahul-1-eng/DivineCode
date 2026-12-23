import { expect, test } from '@playwright/test';

test.beforeEach(async ({page})=>{
  await page.route('**/api/auth/session',r=>r.fulfill({json:{}}));
  await page.addInitScript(()=>{Reflect.deleteProperty(Navigator.prototype,'serviceWorker')});
});

test('mother-inspired film is free and does not autoplay; captions and text are available',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.clock.setFixedTime(new Date('2026-12-24T06:00:00Z'));
  await page.goto('/');
  const link=page.getByRole('link',{name:/Today’s story · The box of grain/});
  await expect(link).toBeVisible();
  await link.click();
  await expect(page.getByRole('heading',{name:'The box of grain'})).toBeVisible();
  await expect(page.getByText('Story idea: Rahul Kumar Sahoo’s mother')).toBeVisible();
  const video=page.locator('video');
  await expect(video).toHaveAttribute('preload','none');
  await expect(video.locator('track')).toHaveAttribute('src','/motivation/grain-box.vtt');
  expect(await video.evaluate(v=>(v as HTMLVideoElement).paused)).toBe(true);
  await expect(page.getByRole('link',{name:'Start focused practice'})).toHaveAttribute('href','/training');
  const request=page.waitForResponse(r=>r.url().endsWith('/motivation/grain-box.mp4')&&[200,206].includes(r.status()));
  await video.evaluate((v:HTMLVideoElement)=>{v.muted=true;return v.play()});
  await request;
  await expect.poll(()=>video.evaluate((v:HTMLVideoElement)=>v.currentTime)).toBeGreaterThan(.1);
  await page.getByRole('button',{name:'Read comic'}).click();
  await expect(page.getByText(/He stayed, eating and resting/)).toBeVisible();
  const comic=page.getByRole('img',{name:'Four illustrated panels: The box of grain'});
  await expect(comic).toBeVisible();
  await expect.poll(()=>comic.evaluate((img:HTMLImageElement)=>img.naturalWidth)).toBe(960);
  await expect(page.locator('video')).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  expect(errors).toEqual([]);
});

test('later daily release has an archive, can return to today, and respects motion preference',async({page})=>{
  await page.clock.setFixedTime(new Date('2026-12-25T06:00:00Z'));
  await page.goto('/motivation');
  await expect(page.getByRole('heading',{name:'The seed beneath the soil'})).toBeVisible();
  await page.getByRole('button',{name:/The box of grain/}).click();
  await expect(page.getByRole('heading',{name:'The box of grain'})).toBeVisible();
  await page.getByRole('button',{name:'Return to today’s film'}).click();
  await expect(page.getByRole('heading',{name:'The seed beneath the soil'})).toBeVisible();
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-scenery','off');
  await page.getByLabel('Appearance settings',{exact:true}).click();
  await page.getByLabel('Animate scenery').check();
  await expect(page.locator('html')).toHaveAttribute('data-scenery','on');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-scenery','on');
});

test('unavailable video still provides the comic without retrying paid media',async({page})=>{
  await page.clock.setFixedTime(new Date('2026-12-24T06:00:00Z'));
  await page.route('**/motivation/grain-box.mp4',r=>r.fulfill({status:503,body:'Media unavailable'}));
  await page.goto('/motivation');
  await expect(page.locator('video')).toBeVisible();
  await page.locator('video').evaluate((v:HTMLVideoElement)=>{v.muted=true;void v.play().catch(()=>{})});
  await expect(page.getByText('The film could not load. Explore the illustrated comic and complete story below.')).toBeVisible();
  await expect(page.getByRole('img',{name:'Four illustrated panels: The box of grain'})).toBeVisible();
});

test('homepage teaser opens a short film only on request', async({page})=>{
  await page.clock.setFixedTime(new Date('2026-12-24T06:00:00Z'));
  await page.goto('/');
  const teaser=page.getByRole('region',{name:'Daily motivation'});
  await expect(teaser.getByRole('link',{name:/The box of grain/})).toBeVisible();
  await expect(teaser.locator('video')).toHaveCount(0);
  const preview=teaser.getByRole('button',{name:'Watch short film'});
  await preview.click();
  await expect(teaser.locator('video')).toBeVisible();
  await expect(teaser.getByRole('button',{name:'Close preview'})).toBeVisible();
  await teaser.getByRole('button',{name:'Close preview'}).click();
  await expect(teaser.locator('video')).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('Today landscape and motivation align at the start of the hero without a blank gap',async({page})=>{
  await page.clock.setFixedTime(new Date('2026-12-24T06:00:00Z'));
  await page.goto('/');
  const left=page.locator('.hero-left');
  const today=page.getByRole('complementary',{name:'Today at DivineCode'});
  const teaser=page.getByRole('region',{name:'Daily motivation'});
  await expect(today).toBeVisible();
  await expect(teaser).toBeVisible();
  const a=(await left.boundingBox())!,b=(await today.boundingBox())!,c=(await teaser.boundingBox())!;
  if(page.viewportSize()!.width>900)expect(Math.abs(a.y-b.y)).toBeLessThanOrEqual(3);
  else expect(b.y-(a.y+a.height)).toBeLessThanOrEqual(36);
  expect(c.y-(b.y+b.height)).toBeLessThanOrEqual(25);
  expect(c.y).toBeGreaterThanOrEqual(b.y+b.height-1);
});
