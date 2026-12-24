import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm } from 'node:fs/promises';

test('loads folders on demand and keeps the selection when the sidebar is reopened', async ({
	page
}) => {
	const requests: string[] = [];
	page.on('request', (request) => {
		const url = new URL(request.url());
		if (url.pathname === '/api/files') requests.push(url.searchParams.get('path') ?? '');
	});
	await page.goto('/');
	const src = page.getByRole('button', { name: 'src', exact: true });
	await expect(src).toBeVisible();
	expect(requests).toEqual(['.']);
	await src.press('ArrowRight');
	const firstChild = page.locator('button[data-parent="src"]').first();
	await expect(firstChild).toBeVisible();
	await src.press('ArrowRight');
	await expect(firstChild).toBeFocused();
	await firstChild.press('ArrowLeft');
	await expect(src).toBeFocused();
	const file = page.getByRole('button', { name: 'app.html', exact: true });
	await file.click();
	const sidebar = page.getByRole('button', { name: 'Toggle left sidebar' });
	await sidebar.click();
	await sidebar.click();
	await expect(file).toHaveAttribute('aria-pressed', 'true');
	expect(requests).toEqual(['.', 'src']);
	await src.press('ArrowLeft');
	await expect(file).toBeHidden();
});

test('retries failed listings, handles empty folders and refreshes', async ({ page }) => {
	await page.route('**/api/files?*', (route) => route.fulfill({ status: 403 }), { times: 1 });
	await page.goto('/');
	await expect(page.getByRole('alert')).toContainText('Folder unavailable');
	await page.route('**/api/files?*', (route) => route.fulfill({ json: [] }), { times: 1 });
	await page.getByRole('button', { name: 'Retry' }).click();
	await expect(page.getByText('Empty folder')).toBeVisible();
	await page.getByRole('button', { name: 'Refresh files' }).click();
	await expect(page.getByRole('button', { name: 'src', exact: true })).toBeVisible();
});

test('file listing rejects outside paths without disclosing filesystem details', async ({
	request
}) => {
	for (const path of ['..', '/', '../outside']) {
		const res = await request.get('/api/files', { params: { path } });
		expect(res.status()).toBe(400);
		expect(await res.json()).toEqual({ message: 'Cannot list folder.' });
	}
});

test('creates manuscripts inline through both folder actions', async ({ page }) => {
	const folder = 'test-' + randomUUID();
	await mkdir(folder);
	try {
		await page.goto('/');
		await expect(
			page.getByText('In Files, hover over a folder, right-click it and choose New manuscript.')
		).toBeVisible();
		const directory = page.getByRole('button', { name: folder, exact: true });
		const add = page.getByRole('button', { name: 'New manuscript in ' + folder });
		await expect(add).toHaveCSS('opacity', '0');
		await directory.hover();
		await expect(add).toHaveCSS('opacity', '1');
		const row = directory.locator('..');
		await expect(row).toHaveCSS('background-color', 'rgb(245, 245, 245)');
		await expect(add).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
		await add.hover();
		await expect(row).toHaveCSS('background-color', 'rgb(245, 245, 245)');
		await expect(add).toHaveCSS('background-color', 'rgb(235, 235, 235)');
		await add.click();
		const filename = page.getByLabel('Manuscript filename');
		await expect(filename).toBeFocused();
		await filename.fill('../outside');
		await filename.press('Enter');
		await expect(page.getByRole('alert')).toHaveText('Enter a filename without folders.');
		await filename.fill('first');
		await filename.press('Enter');
		await expect(page.getByLabel('Manuscript body')).toBeEditable();
		await expect(page.locator('button[data-path="' + folder + '/first.typdoc"]')).toBeVisible();
		expect(await readFile(folder + '/first.typdoc', 'utf8')).toContain('schemaVersion');

		await directory.click({ button: 'right' });
		await page.getByRole('button', { name: 'New manuscript', exact: true }).click();
		await expect(filename).toBeFocused();
		await filename.fill('first.typdoc');
		await page.getByRole('button', { name: 'Create manuscript', exact: true }).click();
		await expect(page.getByRole('alert')).toHaveText('That file already exists.');
		await filename.press('Escape');
		await expect(filename).toHaveCount(0);
		await expect(directory).toBeFocused();
	} finally {
		await rm(folder, { recursive: true, force: true });
	}
});
