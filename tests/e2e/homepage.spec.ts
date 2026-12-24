import { expect, test } from '@playwright/test';

test('opens the TypstDocs home page', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByRole('heading', { name: 'TypstDocs', level: 1 })).toBeVisible();
});
