import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { readFile, rm, writeFile } from 'node:fs/promises';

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
		await page.getByRole('button', { name: 'Preview', exact: true }).click();
		await expect(page.getByTitle('PDF preview')).toBeVisible();
		await page.getByLabel('Template').selectOption('preprint');
		for (const label of ['Download PDF', 'Typst', 'HTML']) {
			const waiting = page.waitForEvent('download', { timeout: 8000 });
			await page.getByRole('button', { name: label, exact: true }).click();
			const file = await waiting;
			expect(await file.failure()).toBeNull();
			const bytes = await readFile(await file.path());
			if (label === 'Download PDF') expect(bytes.toString('ascii', 0, 4)).toBe('%PDF');
			else expect(bytes.toString()).toContain('Introduction');
		}
		await page.getByRole('button', { name: 'Write', exact: true }).click();
		await expect(page.getByLabel('Manuscript title')).toHaveValue('Light & λ');
		await page.getByLabel('Close ' + path).click();
		await expect(body).toHaveCount(0);
	} finally {
		await rm(path, { force: true });
	}
});

test('autosaves and fences the prior writer after takeover', async ({ page, context }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	const second = await context.newPage();
	try {
		await page.goto('/');
		await page.locator('nav').getByLabel('New manuscript').click();
		await page.getByLabel('Filename').fill(path);
		await page.getByRole('button', { name: 'Create', exact: true }).click();
		await page.getByLabel('Manuscript title').fill('Saved via debounce');
		await expect(page.getByRole('status')).toHaveText('Saved');
		await second.goto('/');
		await second.locator('aside').getByRole('button', { name: path }).click();
		await expect(second.getByLabel('Manuscript title')).toHaveValue('Saved via debounce');
		await second.getByText('Take control').click();
		await expect(second.getByRole('status')).toHaveText('Saved');
		await page.getByLabel('Manuscript title').fill('Recovered title');
		await expect(page.getByText('Download unsaved copy')).toBeVisible();
		await second.getByLabel('Close ' + path).click();
		await second.locator('aside').getByRole('button', { name: path }).click();
		await expect(second.getByText('Restore draft')).toBeVisible();
		await second.getByText('Restore draft').click();
		await expect(second.getByLabel('Manuscript title')).toHaveValue('Recovered title');
		await second.getByLabel('Close ' + path).click();
		await expect(second.getByLabel('Manuscript title')).toHaveCount(0);
	} finally {
		await second.close();
		await rm(path, { force: true });
	}
});

test('inserts a rendered equation, reopens it and typesets the result', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await page.goto('/');
		await page.locator('nav').getByLabel('New manuscript').click();
		await page.getByLabel('Filename').fill(path);
		await page.getByRole('button', { name: 'Create', exact: true }).click();
		await page.getByLabel('Manuscript body').click();
		await page.getByRole('tab', { name: 'Elements' }).click();
		await page.getByRole('button', { name: 'Equation', exact: true }).click();
		await page.getByLabel('Typst math').fill('x^2 + y^2');
		await expect(page.getByAltText('x^2 + y^2')).toBeVisible();
		await page.getByLabel('Close ' + path).click();
		await page.getByRole('tab', { name: 'Files' }).click();
		await page.locator('aside').getByRole('button', { name: path }).click();
		await expect(page.getByAltText('x^2 + y^2')).toBeVisible();
		await page.getByRole('button', { name: 'Preview', exact: true }).click();
		await expect(page.getByTitle('PDF preview')).toBeVisible();
		await page.getByLabel('Close ' + path).click();
		await expect(page.getByTitle('PDF preview')).toHaveCount(0);
	} finally {
		await rm(path, { force: true });
	}
});

test('previews images, builds a figure, inserts a citation and opens a read-only split', async ({
	page
}) => {
	const base = 'test-' + randomUUID();
	const path = base + '.typdoc';
	const image = base + '.svg';
	const bib = base + '.bib';
	await writeFile(
		image,
		'<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50"><circle cx="30" cy="30" r="10"/></svg>',
		{ flag: 'wx' }
	);
	await writeFile(
		bib,
		'@book{testkey, title={A Book}, author={Test, Alice}, year={2020}, publisher={Press}}',
		{ flag: 'wx' }
	);
	try {
		await page.goto('/');
		const file = page.locator('aside').getByRole('button', { name: image });
		await file.click();
		await expect(page.getByAltText(image)).toBeVisible();
		await page.getByLabel('Close ' + image).click();
		await page.locator('nav').getByLabel('New manuscript').click();
		await page.getByLabel('Filename').fill(path);
		await page.getByRole('button', { name: 'Create', exact: true }).click();
		const body = page.getByLabel('Manuscript body');
		await file.dragTo(body);
		const figure = body.locator('figure');
		await expect(figure).toBeVisible();
		await file.dragTo(figure);
		await expect(figure.locator('img')).toHaveCount(2);
		await page.getByText('↵ New row').click();
		await expect(figure.locator('.panels')).toHaveCount(2);
		await page.getByLabel('Figure caption').fill('Optics');
		await page.locator('aside').getByRole('button', { name: bib }).dragTo(body);
		await page.getByRole('tab', { name: 'References' }).click();
		await page.getByRole('button', { name: 'testkey' }).click();
		await expect(body.getByText('[testkey]')).toBeVisible();
		await expect(figure).toBeVisible();
		await expect(page.getByRole('status')).toHaveText('Saved');
		await page.getByText('Preview', { exact: true }).click();
		await expect(page.getByTitle('PDF preview')).toBeVisible();
		await page.getByText('Split right').click();
		await expect(page.getByLabel('Right pane').getByText('Read-only')).toBeVisible();
		await page.getByText('Close split').click();
		await page.getByLabel('Close ' + path).click();
		await expect(body).toHaveCount(0);
	} finally {
		for (const f of [path, image, bib]) await rm(f, { force: true });
	}
});
