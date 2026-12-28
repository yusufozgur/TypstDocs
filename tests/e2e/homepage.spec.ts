import { expect, test } from '@playwright/test';

test('opens the TypstDocs home page', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByRole('heading', { name: 'TypstDocs', level: 1 })).toBeVisible();
});

test('remembers resizing, active tabs and collapsed panels', async ({ page }) => {
	await page.goto('/');
	const splitter = page.getByRole('separator', { name: 'Resize left sidebar' });
	const right = page.getByRole('complementary', { name: 'Right sidebar' });
	const elements = right.getByRole('tab', { name: 'Elements' });
	const last = right.getByRole('tab', { name: 'Document' });
	// Key presses before the page becomes interactive have no effect.
	await expect(async () => {
		await right.getByRole('tab', { name: 'Elements' }).press('End');
		await expect(last).toHaveAttribute('aria-selected', 'true', { timeout: 500 });
	}).toPass();
	await last.press('Home');
	await expect(page.getByText('Element preview')).toBeVisible();
	await splitter.press('ArrowRight');
	await expect(splitter).toHaveAttribute('aria-valuenow', '256');
	const rect = await splitter.boundingBox();
	if (!rect) throw new Error('Missing splitter');
	await page.mouse.move(rect.x + 4, rect.y + 20);
	await page.mouse.down();
	await page.mouse.move(rect.x + 44, rect.y + 20);
	await page.mouse.up();
	await expect(splitter).toHaveAttribute('aria-valuenow', '296');
	await page.getByRole('button', { name: 'Toggle right sidebar' }).click();
	await page.reload();
	await expect(splitter).toHaveAttribute('aria-valuenow', '296');
	await expect(page.getByRole('button', { name: 'Toggle right sidebar' })).toHaveAttribute(
		'aria-expanded',
		'false'
	);
	await page.keyboard.press('Alt+2');
	await expect(elements).toHaveAttribute('aria-selected', 'true');
});

test('small screens show one sidebar at a time', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 740 });
	await page.goto('/');
	await expect(page.getByRole('complementary')).toHaveCount(0);
	await page.getByRole('button', { name: 'Toggle left sidebar' }).click();
	await expect(page.getByRole('tab', { name: 'Files' })).toBeVisible();
	await page.getByRole('button', { name: 'Toggle right sidebar' }).click();
	await expect(page.getByRole('complementary')).toHaveCount(1);
	await page.keyboard.press('Escape');
	await expect(page.getByRole('complementary')).toHaveCount(0);
});

test('shows the open files in the header, beside the link to GitHub', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 740 });
	const files = ['README.md', 'AGENTS.md', 'package.json', 'tsconfig.json', 'vite.config.ts'];
	const query = files.map((file) => 'open=' + file).join('&');
	await page.goto('/?' + query + '&active=README.md');
	const header = page.locator('header').first();
	const tabs = header.getByRole('navigation', { name: 'Open files' });
	await expect(tabs.getByTitle('README.md')).toBeInViewport({ ratio: 1 });
	await expect(tabs.getByTitle('vite.config.ts')).not.toBeInViewport();
	await tabs.hover();
	await page.mouse.wheel(0, 1000);
	await expect(tabs.getByTitle('vite.config.ts')).toBeInViewport({ ratio: 1 });
	await expect(header.getByRole('button', { name: 'Toggle right sidebar' })).toBeInViewport({
		ratio: 1
	});
	const link = header.getByRole('link', { name: 'TypstDocs on GitHub' });
	await expect(link).toHaveAttribute('href', 'https://github.com/yusufozgur/TypstDocs');
	// A new tab leaves the open manuscript alone.
	await expect(link).toHaveAttribute('target', '_blank');
});
