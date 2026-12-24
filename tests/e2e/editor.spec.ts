import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';

test('writes, saves and reopens a manuscript', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await page.goto('/');
		await page.locator('nav').getByLabel('New manuscript').click();
		await page.getByLabel('Filename').fill(path);
		await page.getByRole('button', { name: 'Create', exact: true }).click();
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeVisible();
		await page.getByLabel('Manuscript title').fill('Light & λ');
		await body.click();
		await page.keyboard.type('Introduction');
		await page.getByLabel('Block style').selectOption('1');
		await page.getByRole('button', { name: 'Introduction' }).click();
		await page.getByRole('button', { name: 'Save', exact: true }).click();
		await expect(page.getByRole('status')).toHaveText('Saved');
		await page.getByLabel('Close ' + path).click();
		await page.locator('aside').getByRole('button', { name: path }).click();
		await expect(body.locator('h1')).toHaveText('Introduction');
		await expect(page.getByLabel('Manuscript title')).toHaveValue('Light & λ');
		await page.getByLabel('Close ' + path).click();
		await expect(body).toHaveCount(0);
	} finally {
		await rm(path, { force: true });
	}
});
