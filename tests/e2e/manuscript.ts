import type { Page } from '@playwright/test';

export async function createManuscript(page: Page, path: string) {
	const root = page.locator('button[data-path="."]');
	await root.hover();
	await root
		.locator('..')
		.getByRole('button', { name: /^New manuscript in / })
		.click();
	const filename = page.getByLabel('Manuscript filename');
	await filename.fill(path);
	await filename.press('Enter');
}
