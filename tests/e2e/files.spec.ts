import { test, expect } from '@playwright/test';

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
