import { expect, test } from '@playwright/test';

test('project mentor is accessible and supports learning mode selection', async ({ page }) => {
  await page.goto('/project-mentor');
  await expect(page.getByRole('heading', { name: /From curiosity/ })).toBeVisible();
  const generate = page.getByRole('button', { name: 'Generate my project plan' });
  await expect(generate).toBeDisabled();
  await page.getByLabel('What do you want to build or understand?').fill('Build a real-time coding platform');
  await expect(generate).toBeEnabled();
  const drona = page.getByRole('button', { name: /Drona/ });
  await drona.click();
  await expect(drona).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: /Krishna/ })).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBeTruthy();
});

test('home navigation reaches project mentor', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: /Project Mentor/i }).first().click();
  await expect(page).toHaveURL(/\/project-mentor/);
});
