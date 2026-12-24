import { expect, test } from '@playwright/test';

test.describe('LedgerFlow smoke flows', () => {
  test('landing page links to login and demo workspace', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'LedgerFlow' })).toBeVisible();
    await page.getByRole('link', { name: /Đăng nhập/i }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('button', { name: /Thử tài khoản Demo/i })).toBeVisible();
  });
});
