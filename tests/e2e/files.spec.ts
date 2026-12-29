import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';

test('loads folders on demand and keeps the selection when the sidebar is reopened', async ({
	page
}) => {
	const requests: string[] = [];
	page.on('request', (request) => {
		const url = new URL(request.url());
		if (url.pathname === '/api/files' && request.method() === 'GET')
			requests.push(url.searchParams.get('path') ?? '');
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
	const file = page
		.getByRole('tabpanel', { name: 'Files' })
		.getByRole('button', { name: 'app.html', exact: true });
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

test('creates and edits source files, renames open entries and sends deleted folders to trash', async ({
	page
}) => {
	const folder = 'test-' + randomUUID();
	const renamed = folder + '-renamed';
	await mkdir(folder);
	try {
		await page.goto('/');
		const files = page.getByRole('complementary', { name: 'Left sidebar' });
		const directory = files.getByRole('button', { name: folder, exact: true });
		await directory.hover();
		await files.getByRole('button', { name: 'New file in ' + folder }).click();
		await files.getByLabel('Filename', { exact: true }).fill('notes.typ');
		await files.getByLabel('Filename', { exact: true }).press('Enter');

		const source = page.getByLabel('File source');
		await source.fill('= Notes\nSome text.');
		await source.press('Control+s');
		await expect.poll(() => readFile(folder + '/notes.typ', 'utf8')).toBe('= Notes\nSome text.');
		await source.fill('= Updated');
		await files.getByRole('button', { name: 'notes.typ', exact: true }).click({ button: 'right' });
		await files.getByRole('button', { name: 'Rename', exact: true }).click();
		await files.getByLabel('New name').fill('updated.typ');
		await files.getByLabel('New name').press('Enter');
		await expect(source).toHaveValue('= Updated');
		// The explorer opens no menu until it has finished, and then focuses the entry.
		await expect(files.getByRole('button', { name: 'updated.typ', exact: true })).toBeFocused();

		await directory.click({ button: 'right' });
		await files.getByRole('button', { name: 'Rename', exact: true }).click();
		await files.getByLabel('New name').fill(renamed);
		await files.getByLabel('New name').press('Enter');
		await expect(
			page.getByRole('navigation', { name: 'Open files' }).getByTitle(renamed + '/updated.typ')
		).toBeVisible();
		await expect(source).toHaveValue('= Updated');
		await expect(files.getByRole('button', { name: renamed, exact: true })).toBeFocused();

		await files
			.getByRole('button', { name: 'updated.typ', exact: true })
			.click({ button: 'right' });
		page.once('dialog', (dialog) => dialog.dismiss());
		await files.getByRole('button', { name: 'Delete', exact: true }).click();
		await expect(source).toBeVisible();

		await files.getByRole('button', { name: renamed, exact: true }).click({ button: 'right' });
		page.once('dialog', (dialog) => dialog.accept());
		await files.getByRole('button', { name: 'Delete', exact: true }).click();
		await expect(source).toHaveCount(0);
		await expect(files.getByRole('button', { name: renamed, exact: true })).toHaveCount(0);
		const trash = await readdir('.typstdocs-trash');
		const contents = await Promise.all(
			trash.map((item) =>
				readFile('.typstdocs-trash/' + item + '/' + renamed + '/updated.typ', 'utf8').catch(
					() => null
				)
			)
		);
		expect(contents).toContain('= Updated');
	} finally {
		for (const path of [folder, renamed]) await rm(path, { recursive: true, force: true });
		for (const item of await readdir('.typstdocs-trash').catch(() => [])) {
			const contents = await readdir('.typstdocs-trash/' + item).catch((): string[] => []);
			if (contents.includes(renamed)) await rm('.typstdocs-trash/' + item, { recursive: true });
		}
	}
});

test('moves a manuscript with unsaved edits into another folder', async ({ page }) => {
	const folder = 'test-' + randomUUID();
	await mkdir(folder + '/drafts', { recursive: true });
	await writeFile(folder + '/dot.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>');
	const panels = [{ src: 'dot.svg', width: 100, breakBefore: false }];
	const manuscript = {
		schemaVersion: 9,
		metadata: { authors: [], language: 'en' },
		publication: { template: 'default', options: { fontSize: 11 } },
		content: {
			type: 'doc',
			content: [
				{ type: 'figure', attrs: { id: 'a', caption: [], panels } },
				{ type: 'paragraph', content: [{ type: 'text', text: 'Text' }] }
			]
		}
	};
	await writeFile(folder + '/paper.typdoc', JSON.stringify(manuscript));
	try {
		await page.goto('/?open=' + folder + '/paper.typdoc');
		const body = page.getByLabel('Manuscript body');
		await body.getByText('Text').click();
		await page.keyboard.press('End');
		await page.keyboard.type(' typed');
		const files = page.getByRole('complementary', { name: 'Left sidebar' });
		await files.getByRole('button', { name: folder, exact: true }).click();
		const row = files.getByRole('button', { name: 'paper.typdoc', exact: true });
		await row.click({ button: 'right' });
		await files.getByRole('button', { name: 'Move', exact: true }).click();
		await files.getByRole('button', { name: 'Move to drafts', exact: true }).click();
		const moved = folder + '/drafts/paper.typdoc';
		await expect(page.getByLabel('Close ' + moved)).toBeVisible();
		await expect(body.getByText('Text typed')).toBeVisible();
		await expect(files.locator('[data-path="' + moved + '"]')).toBeVisible();
		const text = await readFile(moved, 'utf8');
		expect(text).toContain('Text typed');
		expect(text).toContain('"../dot.svg"');
		expect(await readdir(folder)).toEqual(['dot.svg', 'drafts']);
	} finally {
		await page.goto('about:blank');
		await rm(folder, { recursive: true, force: true });
	}
});
