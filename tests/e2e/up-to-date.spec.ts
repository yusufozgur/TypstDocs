import { expect, test, type Page } from './test.js';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { manuscript, paragraph, words } from './manuscript.js';

let folder: string;
test.beforeEach(async () => {
	folder = 'test-' + randomUUID();
	await mkdir(folder);
});
test.afterEach(() => rm(folder, { recursive: true, force: true }));

const text = (content: string) => manuscript([paragraph(words(content))]);
const files = (page: Page) => page.getByRole('complementary', { name: 'Left sidebar' });
const tab = (page: Page, name: string) =>
	page.getByRole('navigation', { name: 'Open files' }).getByTitle(folder + '/' + name);

async function rename(page: Page, path: string, name: string) {
	await files(page)
		.locator('[data-path="' + path + '"]')
		.click({ button: 'right' });
	await files(page).getByRole('button', { name: 'Rename', exact: true }).click();
	await files(page).getByLabel('New name').fill(name);
	await files(page).getByLabel('New name').press('Enter');
}

async function openFolder(page: Page) {
	const item = files(page).locator('[data-path="' + folder + '"]');
	if ((await item.getAttribute('aria-expanded')) !== 'true') await item.click();
}

test('keeps the draft of a manuscript that is renamed or moves with its folder', async ({
	page
}) => {
	const path = folder + '/paper.typdoc';
	await writeFile(path, text('Original'));
	await page.goto('/?open=' + path);
	const body = page.getByLabel('Manuscript body');
	await expect(body).toBeEditable();
	await writeFile(path, text('Elsewhere'));
	await body.fill('My version');
	await page.getByRole('button', { name: 'Use the other version' }).click();
	const restore = page.getByRole('button', { name: 'Restore draft' });
	await expect(restore).toBeVisible();
	await openFolder(page);
	await rename(page, path, 'final.typdoc');
	await expect(tab(page, 'final.typdoc')).toBeVisible();
	await expect(restore).toBeVisible();
	const moved = folder + '-moved';
	try {
		await rename(page, folder, moved);
		await expect(
			page.getByRole('navigation', { name: 'Open files' }).getByTitle(moved + '/final.typdoc')
		).toBeVisible();
		await restore.click();
		await expect(body).toHaveText('My version');
		await expect.poll(() => readFile(moved + '/final.typdoc', 'utf8')).toContain('My version');
	} finally {
		await rm(moved, { recursive: true, force: true });
	}
});

test('undoes edits from before an image was renamed without its old name', async ({ page }) => {
	const image = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"/>';
	const path = folder + '/paper.typdoc';
	await writeFile(folder + '/chart.svg', image);
	const panels = [{ src: 'chart.svg', width: 100, breakBefore: false }];
	const figure = { type: 'figure', attrs: { id: 'f', panels, caption: [] } };
	await writeFile(path, manuscript([figure, paragraph(words('Text'))]));
	await page.goto('/?open=' + path);
	const body = page.getByLabel('Manuscript body');
	await body.getByLabel('Figure caption').click();
	await page.keyboard.type('Calls');
	await expect.poll(() => readFile(path, 'utf8')).toContain('Calls');
	await openFolder(page);
	await rename(page, folder + '/chart.svg', 'calls.svg');
	await expect.poll(() => readFile(path, 'utf8')).toContain('calls.svg');
	await body.getByText('Text').click();
	await page.keyboard.press('Control+z');
	await expect(body.getByLabel('Figure caption')).toHaveText('');
	await expect.poll(() => readFile(path, 'utf8')).not.toContain('Calls');
	expect(await readFile(path, 'utf8')).toContain('calls.svg');
	expect(await readFile(path, 'utf8')).not.toContain('chart.svg');
	await page.keyboard.press('Control+Shift+z');
	await expect.poll(() => readFile(path, 'utf8')).toContain('Calls');
	expect(await readFile(path, 'utf8')).not.toContain('chart.svg');
});

test('shows outside changes in the tab of a source file', async ({ page }) => {
	const path = folder + '/refs.bib';
	await writeFile(path, '@book{one}\n');
	await page.goto('/?open=' + path);
	const source = page.getByLabel('File source');
	await expect(source).toHaveValue('@book{one}\n');
	await writeFile(path, '@book{one}\n@book{two}\n');
	await page.evaluate(() => window.dispatchEvent(new Event('focus')));
	await expect(source).toHaveValue('@book{one}\n@book{two}\n');
	await source.fill('@book{mine}\n');
	await source.press('Control+s');
	await expect.poll(() => readFile(path, 'utf8')).toBe('@book{mine}\n');
	// Unsaved edits stay.
	await expect(page.getByText('Saved', { exact: true })).toBeVisible();
	await source.fill('@book{unsaved}\n');
	await writeFile(path, '@book{other}\n');
	await page.evaluate(() => window.dispatchEvent(new Event('focus')));
	await source.press('Control+s');
	await expect(page.getByRole('alert')).toContainText('File changed on disk');
	await expect(source).toHaveValue('@book{unsaved}\n');
});

test('updates a read-only pane and window after each save', async ({ page, context }) => {
	const path = folder + '/paper.typdoc';
	const lines = Array.from({ length: 60 }, (_, i) => paragraph(words('Line ' + i)));
	await writeFile(path, manuscript(lines));
	await page.goto('/?open=' + path);
	const bodies = page.getByLabel('Manuscript body');
	await expect(bodies).toBeEditable();
	await tab(page, 'paper.typdoc').click({ button: 'right' });
	await page.getByRole('button', { name: /^Split/ }).click();
	await expect(bodies).toHaveCount(2);
	const other = await context.newPage();
	await other.goto('/?open=' + path);
	await expect(other.getByLabel('Manuscript body')).toContainText('Line 0');
	const pane = page.getByRole('region', { name: 'Second pane' }).locator('article');
	await expect(pane).toContainText('Line 59');
	await pane.evaluate((element) => (element.scrollTop = 400));
	await bodies.first().getByText('Line 0', { exact: true }).click();
	await page.keyboard.type('New ');
	await expect(bodies.nth(1)).toContainText('New ');
	await expect(other.getByLabel('Manuscript body')).toContainText('New ');
	expect(await pane.evaluate((element) => element.scrollTop)).toBe(400);
	await expect(bodies.nth(1)).toHaveAttribute('contenteditable', 'false');
});

test('closes a manuscript that is still opening', async ({ page }) => {
	const path = folder + '/paper.typdoc';
	await writeFile(path, text('Text'));
	let answer = () => {};
	const held = new Promise<void>((resolve) => (answer = resolve));
	await page.route('**/api/document', async (route) => {
		await held;
		await route.continue();
	});
	await page.goto('/?open=' + path);
	const close = page.getByLabel('Close ' + path);
	await close.click();
	await expect(close).toHaveCount(0);
	// The file is free again once the server has answered.
	const freed = page.waitForRequest(
		(request) => !!request.postData()?.includes('"action":"close"')
	);
	answer();
	await freed;
});
