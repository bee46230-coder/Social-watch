import { test, expect } from '@playwright/test';

test('homepage explains the consent-first purpose and current product status', async ({ page }) => {
  const response = await page.goto('/');
  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle(/Social Watch/i);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/Share with clarity/i);
  await expect(page.getByText(/social analytics/i).first()).toBeVisible();
  await expect(page.getByText(/authorized OAuth/i).first()).toBeVisible();
  await expect(page.getByText(/preview/i)).toHaveCount(0);
});

for (const route of ['/guide', '/checklist', '/about', '/privacy', '/terms', '/app']) {
  test(`public route ${route} loads successfully`, async ({ page }) => {
    const response = await page.goto(route);
    expect(response?.status(), `${route} should return HTTP 200`).toBe(200);
    await expect(page.locator('body')).not.toBeEmpty();
  });
}

test('homepage links to privacy and terms information', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: /privacy/i }).first()).toHaveAttribute('href', /privacy/);
  await expect(page.getByRole('link', { name: /terms/i }).first()).toHaveAttribute('href', /terms/);
});
