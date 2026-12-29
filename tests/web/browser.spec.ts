import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFile, cp, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { devices, expect, test, type Page } from '@playwright/test';

async function openExample(page: Page) {
	const problems: string[] = [];
	page.on('pageerror', (error) => problems.push(error.message));
	await page.goto('./');
	const body = page.getByLabel('Manuscript body');
	await expect(body).toBeEditable();
	return { body, problems };
}

test('shows the example with its images, equations and references', async ({ page }) => {
	const outside: string[] = [];
	page.on('request', (request) => {
		if (!/^(http:\/\/127\.0\.0\.1:4174\/TypstDocs\/|data:|blob:)/.test(request.url()))
			outside.push(request.url());
	});
	const { body, problems } = await openExample(page);
	await expect(page).toHaveURL(/\/TypstDocs\/\?open=example\.typdoc$/);
	const image = body.locator('figure img').first();
	await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).not.toBe(0);
	await expect(body.locator('[data-kind="equation"] img').first()).toBeVisible();
	await expect(body.locator('[data-kind="bibliography"]').getByRole('listitem')).toContainText(
		'Typst'
	);
	await page.getByRole('tab', { name: 'Outline' }).click();
	const entries = page.locator('.outline-target');
	await expect(entries.first()).toHaveText('Abstract');
	await expect(entries.last()).toHaveText('References');
	await entries.last().click();
	await expect(body.locator('[data-kind="bibliography"]')).toBeInViewport();
	await entries.first().click();
	await expect(body.locator('[data-kind="abstract"]')).toBeInViewport();
	await page.keyboard.press('Home');
	await page.keyboard.type('Typed here. ');
	await expect(body.locator('[data-kind="abstract"]')).toContainText('Typed here. Your abstract.');
	expect(outside).toEqual([]);
	expect(problems).toEqual([]);
});

test('exports every format', async ({ page }) => {
	await openExample(page);
	await page.getByRole('button', { name: 'Switch to preview' }).click();
	await expect(page.getByTitle('PDF preview')).toBeVisible();
	const format = page.getByLabel('Export format');
	for (const [value, start] of [
		['pdf', '%PDF-'],
		['html', '<!DOCTYPE html>'],
		['typ', '#'],
		['zip', 'PK']
	]) {
		await format.selectOption(value);
		const button = page.getByRole('button', { name: 'Download', exact: true });
		await expect(button).toBeEnabled();
		const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
		expect(download.suggestedFilename()).toBe('example.' + value);
		expect((await readFile(await download.path(), 'latin1')).startsWith(start)).toBe(true);
	}
});

test('explains equation errors', async ({ page }) => {
	const { body } = await openExample(page);
	await body.locator('[data-kind="equation"]').first().click();
	const help = page.getByRole('link', { name: 'Help with equations' });
	await expect(help).toHaveAttribute('href', 'https://typst.app/docs/reference/math/');
	await expect(page.getByRole('tooltip')).toHaveCount(0);
	await help.hover();
	await expect(page.getByRole('tooltip')).toContainText('sqrt(x)');
	await page.getByLabel('Typst math').fill('x + foo');
	await expect(
		page.getByRole('group', { name: 'Equation', exact: true }).getByRole('status')
	).toContainText('Unknown variable: foo (character 5)');
});

test('keeps edits after a reload and lets one tab edit at a time', async ({ page, context }) => {
	const { body } = await openExample(page);
	await body.locator('p').last().click();
	await page.keyboard.press('End');
	await page.keyboard.type(' Kept text');
	await expect(page.getByRole('status')).toHaveText('Saved');
	await page.reload();
	await expect(body).toContainText('Kept text');
	await expect(body).toBeEditable();

	const second = await context.newPage();
	await second.goto('./');
	const other = second.getByLabel('Manuscript body');
	await expect(other).toContainText('Kept text');
	await expect(other).toHaveAttribute('contenteditable', 'false');
	await second.getByRole('button', { name: 'Take control' }).click();
	await expect(other).toBeEditable();
	await body.locator('p').last().click();
	await page.keyboard.type('!');
	await expect(body).toHaveAttribute('contenteditable', 'false', { timeout: 15000 });
	await expect(page.getByText('Download unsaved copy')).toBeVisible();
});

test('uploads, renames, deletes and backs up files', async ({ page }) => {
	await openExample(page);
	const files = page.getByRole('complementary', { name: 'Left sidebar' });
	const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>';
	const upload = { name: 'dot.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) };
	await page.getByLabel('Files to upload').setInputFiles(upload);
	const dot = files.getByRole('button', { name: 'dot.svg', exact: true });
	await dot.click();
	await expect(page.getByAltText('dot.svg')).toBeVisible();
	await page.getByLabel('Files to upload').setInputFiles(upload);
	await expect(files.getByRole('alert')).toHaveText('dot.svg: That name already exists.');

	await dot.click({ button: 'right' });
	await files.getByRole('button', { name: 'Rename', exact: true }).click();
	await files.getByLabel('New name').fill('point.svg');
	await files.getByLabel('New name').press('Enter');
	const point = files.getByRole('button', { name: 'point.svg', exact: true });
	await expect(point).toBeVisible();
	page.on('dialog', (dialog) => void dialog.accept());
	await point.click({ button: 'right' });
	await files.getByRole('button', { name: 'Delete', exact: true }).click();
	await expect(point).toHaveCount(0);

	const [backup] = await Promise.all([
		page.waitForEvent('download'),
		page.getByRole('button', { name: 'Download everything' }).click()
	]);
	const archive = await readFile(await backup.path(), 'latin1');
	for (const name of ['example.typdoc', 'frog.svg', 'sample.bib', 'point.svg'])
		expect(archive).toContain(name);
});

test('moves files into a new folder and keeps the images of a moved manuscript', async ({
	page
}) => {
	const { body, problems } = await openExample(page);
	const files = page.getByRole('complementary', { name: 'Left sidebar' });
	const file = (name: string) => files.getByRole('button', { name, exact: true });
	await file('example.typdoc').click({ button: 'right' });
	await file('Move').click();
	await expect(file('Move to My papers')).toHaveCount(0);
	await file('Move to a new folder in My papers').click();
	await files.getByLabel('Folder name').fill('drafts');
	await files.getByLabel('Folder name').press('Enter');
	await expect(file('drafts')).toBeVisible();
	await expect(page.getByLabel('Close drafts/example.typdoc')).toBeVisible();
	const image = body.locator('figure img').first();
	await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).not.toBe(0);
	await expect(body.locator('[data-kind="bibliography"]').getByRole('listitem')).toContainText(
		'Typst'
	);

	// Dragging moves files too.
	await file('frog.svg').dragTo(file('drafts'));
	await expect(files.locator('[data-path="drafts/frog.svg"]')).toBeVisible();
	await expect(files.locator('[data-path="frog.svg"]')).toHaveCount(0);
	await expect(image).toHaveAttribute('alt', 'frog.svg');
	await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).not.toBe(0);

	// The folder disappears with its last file.
	for (const name of ['frog.svg', 'example.typdoc']) {
		await file(name).click({ button: 'right' });
		await file('Move').click();
		await file('Move to My papers').click();
		await expect(files.locator('[data-path="' + name + '"]')).toBeVisible();
	}
	await expect(file('drafts')).toHaveCount(0);
	await expect(files.getByRole('alert')).toHaveCount(0);
	await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).not.toBe(0);
	expect(problems).toEqual([]);
});

test('creates a manuscript and opens it again', async ({ page }) => {
	const { body } = await openExample(page);
	const root = page.locator('button[data-path="."]');
	await root.hover();
	await root
		.locator('..')
		.getByRole('button', { name: /^New manuscript in / })
		.click();
	await page.getByLabel('Manuscript filename').fill('paper');
	await page.getByLabel('Manuscript filename').press('Enter');
	await expect(page.getByLabel('Close paper.typdoc')).toBeVisible();
	const visible = page.locator('article:not([hidden])').getByLabel('Manuscript body');
	await visible.click();
	await page.keyboard.type('First words');
	await expect(page.locator('article:not([hidden])').getByRole('status')).toHaveText('Saved');
	await page.getByLabel('Close paper.typdoc').click();
	await expect(page.getByLabel('Close paper.typdoc')).toHaveCount(0);
	await expect(body).toHaveCount(1);
	await page.locator('aside').getByRole('button', { name: 'paper.typdoc' }).click();
	await expect(visible).toHaveText('First words');
});

for (const device of ['Pixel 7', 'iPad']) {
	test('previews a web page in the Preprint style on a ' + device, async ({ browser, baseURL }) => {
		const phone = device !== 'iPad';
		const context = await browser.newContext({
			// Chromium divides the width of the sandboxed preview by an emulated pixel density.
			...(phone
				? { ...devices[device], deviceScaleFactor: 1 }
				: {
						hasTouch: true,
						userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari'
					}),
			baseURL
		});
		// Playwright reports a single touch point.
		if (!phone)
			await context.addInitScript(() =>
				Object.defineProperty(navigator, 'maxTouchPoints', { value: 5 })
			);
		const page = await context.newPage();
		await openExample(page);
		await page.getByRole('button', { name: 'Switch to preview' }).click();
		const preview = page.frameLocator('[title="HTML preview"]');
		await expect(preview.getByRole('heading', { name: 'Your Paper' })).toHaveCSS(
			'border-top-style',
			'solid'
		);
		// The page fits the screen.
		const frame = (await page.getByTitle('HTML preview').boundingBox())!;
		expect(await preview.locator('html').evaluate(() => innerWidth)).toBe(Math.round(frame.width));
		expect(
			await preview.locator('html').evaluate((html) => html.scrollWidth - html.clientWidth)
		).toBe(0);

		await page.getByRole('button', { name: 'Switch to editor' }).click();
		await page.getByRole('button', { name: 'Toggle left sidebar' }).click();
		if (!phone) await page.getByRole('button', { name: 'Toggle left sidebar' }).click();
		await page.getByRole('button', { name: 'Actions for My papers' }).click();
		await page.getByRole('button', { name: 'New manuscript', exact: true }).click();
		await page.getByLabel('Manuscript filename').fill('paper');
		await page.getByLabel('Manuscript filename').press('Enter');
		await expect(page.getByLabel('Close paper.typdoc')).toBeVisible();
		if (phone) await page.keyboard.press('Escape');
		await page
			.locator('article:not([hidden])')
			.getByRole('button', { name: 'Switch to preview' })
			.click();
		if (phone) await page.getByRole('button', { name: 'Toggle right sidebar' }).click();
		await expect(page.getByLabel('Export format')).toHaveValue('html');
		await expect(page.getByLabel('Template')).toHaveValue('preprint');
		await context.close();
	});
}

test('collapses sections and lists them in the table of contents', async ({ page }) => {
	const { body, problems } = await openExample(page);
	const right = page.getByRole('complementary', { name: 'Right sidebar' });
	await body.locator('[data-kind="abstract"]').click();
	await right.getByRole('tab', { name: 'Elements' }).click();
	await right.getByRole('button', { name: 'Table of contents' }).click();
	const contents = body.getByRole('navigation', { name: 'Table of contents' });
	const entries = contents.locator('.entry');
	await expect(entries.first()).toHaveText('Introduction');
	await expect(entries.last()).toHaveText('References');
	await expect(contents).not.toContainText('Abstract');

	const heading = body.locator('h1', { hasText: 'Some examples to get started' });
	const inside = body.locator('h2', { hasText: 'How to include Figures' });
	const arrow = body.locator('.fold-mark:has(+ h1) .fold-arrow').last();
	await page.mouse.move(0, 0);
	await expect(arrow).toHaveCSS('opacity', '0');
	await heading.hover();
	await expect(arrow).toHaveCSS('opacity', '1');
	const [text, mark] = [(await heading.boundingBox())!, (await arrow.boundingBox())!];
	expect(Math.abs(text.y - mark.y)).toBeLessThan(2);
	expect(mark.x + mark.width).toBeLessThanOrEqual(text.x + 1);
	await arrow.click();
	await expect(inside).toBeHidden();
	await expect(body.locator('figure')).toBeHidden();
	await expect(body.locator('[data-kind="bibliography"]')).toBeVisible();
	await page.mouse.move(0, 0);
	await expect(arrow).toHaveCSS('opacity', '1');

	// Going to a hidden heading opens its section, and typing after a collapsed heading does too.
	await entries.filter({ hasText: 'How to include Figures' }).click();
	await expect(inside).toBeInViewport();
	await arrow.click();
	await heading.click();
	await page.keyboard.press('End');
	await page.keyboard.press('Enter');
	await page.keyboard.type('Seen');
	await expect(body.locator('p', { hasText: 'Seen' })).toBeVisible();
	await expect(inside).toBeVisible();

	await arrow.click();
	await page.keyboard.press('Control+f');
	await page.getByLabel('Find text').fill('This frog');
	await page.getByLabel('Find text').fill('automatic numbering');
	await expect(body.locator('.current-match')).toBeInViewport();

	await contents.hover();
	await contents.getByRole('button', { name: 'Collapse table of contents' }).click();
	await expect(entries).toHaveCount(0);
	await contents.getByRole('button', { name: 'Expand table of contents' }).click();
	await expect(entries.first()).toBeVisible();
	await expect(page.getByRole('status').first()).toHaveText('Saved');
	await page.reload();
	await expect(inside).toBeVisible();
	expect(problems).toEqual([]);
});

test('shows the cursor in the text fields of a selected block', async ({ page }) => {
	const { body } = await openExample(page);
	for (const kind of ['authors', 'bibliography']) {
		const block = body.locator('[data-kind="' + kind + '"]');
		await block.click({ position: { x: 4, y: 4 } });
		await expect(block).toHaveClass(/ProseMirror-selectednode/);
		if (kind === 'bibliography') await block.getByText('Edit BibTeX').click();
		const field = block.locator('textarea, .text-field [role="textbox"]');
		await field.click();
		await expect(field).toBeFocused();
		await expect(field).not.toHaveCSS('caret-color', 'rgba(0, 0, 0, 0)');
	}
});

for (const device of ['Pixel 7', 'iPad (gen 7)'])
	test('fits touch screens on ' + device, async ({ browser, baseURL }) => {
		const context = await browser.newContext({ ...devices[device], baseURL });
		const page = await context.newPage();
		const { body, problems } = await openExample(page);
		await expect(page.getByRole('complementary')).toHaveCount(0);

		const button = (name: string) => page.getByRole('button', { name, exact: true });
		const names = ['Bold', 'Redo', 'Find', 'Zoom', 'Switch to preview'];
		const boxes = await Promise.all(names.map((name) => button(name).boundingBox()));
		for (const box of boxes) {
			expect(box!.height).toBeGreaterThanOrEqual(40);
			expect(box!.width).toBeGreaterThanOrEqual(40);
			expect(Math.abs(box!.y + box!.height / 2 - boxes[0]!.y - boxes[0]!.height / 2)).toBeLessThan(
				2
			);
		}
		await button('Zoom').tap();
		await expect(page.getByLabel('Zoom level')).toBeInViewport({ ratio: 0.9 });
		await expect(page.locator('.tooltip:visible')).toHaveCount(0);

		// The figure's buttons are visible without a tap and leave the image uncovered.
		const figure = body.locator('figure').first();
		const add = figure.getByRole('button', { name: 'Add an image to row 1' });
		await expect(figure.locator('.controls')).toHaveCSS('opacity', '1');
		const image = (await figure.locator('img').first().boundingBox())!;
		const box = (await add.boundingBox())!;
		expect(box.width).toBeGreaterThanOrEqual(40);
		expect(box.y).toBeGreaterThanOrEqual(image.y + image.height);
		await add.tap();
		await figure.getByRole('button', { name: 'frog.svg' }).tap();
		await expect(figure.locator('img')).toHaveCount(2);

		await button('Toggle right sidebar').tap();
		await expect(page.getByRole('complementary')).toBeVisible();
		await button('Close sidebar').tap({ position: { x: 20, y: 300 } });
		await expect(page.getByRole('complementary')).toHaveCount(0);
		await button('Toggle left sidebar').tap();
		await page.getByRole('tab', { name: 'Outline' }).tap();
		await page.locator('.outline-target', { hasText: 'How to add Tables' }).tap();
		await expect(page.getByRole('complementary')).toHaveCount(0);
		await expect(body.locator('h2', { hasText: 'How to add Tables' })).toBeInViewport();
		const overflow = () => document.documentElement.scrollWidth - innerWidth;
		expect(await page.evaluate(overflow)).toBe(0);
		expect(problems).toEqual([]);
		await context.close();
	});

test('opens sidebars by swiping and splits within reach on a phone', async ({
	browser,
	baseURL
}) => {
	const context = await browser.newContext({ ...devices['Pixel 7'], baseURL });
	const page = await context.newPage();
	const { problems } = await openExample(page);
	const touch = await context.newCDPSession(page);
	const size = page.viewportSize()!;
	async function swipe(from: number, to: number, y = size.height / 2, down = 0) {
		await touch.send('Input.dispatchTouchEvent', {
			type: 'touchStart',
			touchPoints: [{ x: from, y }]
		});
		for (const part of [0.3, 0.6, 1])
			await touch.send('Input.dispatchTouchEvent', {
				type: 'touchMove',
				touchPoints: [{ x: from + (to - from) * part, y: y + down * part }]
			});
		await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	}
	const left = page.getByRole('complementary', { name: 'Left sidebar' });
	const right = page.getByRole('complementary', { name: 'Right sidebar' });
	await swipe(100, 300);
	await expect(left).toBeVisible();
	await swipe(300, 100);
	await expect(left).toHaveCount(0);
	await expect(right).toHaveCount(0);
	await swipe(300, 100);
	await expect(right).toBeVisible();
	await swipe(100, 300);
	await expect(right).toHaveCount(0);

	// Scrolling the page or the toolbar opens nothing.
	await swipe(300, 200, 500, -200);
	const tools = (await page.getByRole('button', { name: 'Bold', exact: true }).boundingBox())!;
	await swipe(300, 100, tools.y + 20);
	await expect(page.getByRole('complementary')).toHaveCount(0);

	const tab = page.getByRole('navigation', { name: 'Open files' }).getByTitle('example.typdoc');
	await tab.click({ button: 'right' });
	await page.getByRole('button', { name: 'Split below' }).tap();
	const second = page.getByRole('region', { name: 'Second pane' });
	const close = second.getByRole('button', { name: 'Close split' });
	await expect(close).toBeInViewport({ ratio: 1 });
	const box = (await close.boundingBox())!;
	expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(40);
	expect((await second.boundingBox())!.y).toBeGreaterThan(size.height / 3);
	await page.setViewportSize({ width: size.height, height: size.width });
	await expect.poll(async () => (await second.boundingBox())!.x).toBeGreaterThan(size.height / 3);
	await close.tap();
	await expect(second).toHaveCount(0);
	await tab.click({ button: 'right' });
	await expect(page.getByRole('button', { name: 'Split right' })).toBeVisible();
	expect(problems).toEqual([]);
	await context.close();
});

test('offers the same actions for every file on a phone', async ({ browser, baseURL }) => {
	const context = await browser.newContext({ ...devices['Pixel 7'], baseURL });
	const page = await context.newPage();
	const { problems } = await openExample(page);
	await page.getByRole('button', { name: 'Toggle left sidebar' }).tap();
	const files = page.getByRole('complementary', { name: 'Left sidebar' });
	const button = (name: string) => files.getByRole('button', { name, exact: true });
	for (const name of ['example.typdoc', 'frog.svg', 'sample.bib']) {
		await button('Actions for ' + name).tap();
		for (const action of ['Download', 'Rename', 'Move', 'Delete'])
			await expect(button(action)).toBeInViewport({ ratio: 1 });
		await button('Actions for ' + name).tap();
		await expect(button('Rename')).toHaveCount(0);

		// Android would drag a draggable file instead of opening its menu when the author holds it.
		// Playwright cannot simulate that.
		await expect(button(name)).toHaveAttribute('draggable', 'false');
	}
	await button('Actions for frog.svg').tap();
	const [download] = await Promise.all([page.waitForEvent('download'), button('Download').tap()]);
	expect(download.suggestedFilename()).toBe('frog.svg');
	await button('Actions for My papers').tap();
	await expect(button('New manuscript')).toBeVisible();
	const more = (await button('Actions for My papers').boundingBox())!;
	const refresh = (await button('Refresh files').boundingBox())!;
	expect(more.x + more.width).toBeLessThanOrEqual(refresh.x);
	await page.screenshot({ path: test.info().outputPath('menu.png') });
	expect(problems).toEqual([]);
	await context.close();
});

test('opens the files of the last visit again', async ({ page }) => {
	await openExample(page);
	const files = page.getByRole('complementary', { name: 'Left sidebar' });
	const close = (name: string) => page.getByLabel('Close ' + name, { exact: true });
	await files.getByRole('button', { name: 'sample.bib', exact: true }).click();
	await expect(page.getByLabel('File source')).toBeVisible();
	await page.goto('./');
	await expect(page.getByLabel('File source')).toBeVisible();
	await expect(close('example.typdoc')).toBeVisible();
	await close('example.typdoc').click();
	await expect(close('example.typdoc')).toHaveCount(0);
	await page.goto('./');
	await expect(page.getByLabel('File source')).toBeVisible();
	await expect(close('example.typdoc')).toHaveCount(0);
	await close('sample.bib').click();
	await expect(close('sample.bib')).toHaveCount(0);
	await page.goto('./');
	await expect(page.getByText('No manuscript open')).toBeVisible();
	await expect(files.getByRole('button', { name: 'sample.bib', exact: true })).toBeVisible();
	await expect(close('sample.bib')).toHaveCount(0);
});

test('remembers dark mode and otherwise follows the device', async ({ page }) => {
	const { body } = await openExample(page);
	const root = page.locator('html');
	const button = page.getByRole('button', { name: 'Dark mode' });
	await expect(root).toHaveAttribute('data-theme', 'light');
	await button.click();
	await expect(root).toHaveAttribute('data-theme', 'dark');
	await expect(page.locator('.sheet')).toHaveCSS('background-color', 'rgb(30, 30, 30)');
	await expect(body.locator('[data-kind="equation"] img').first()).toHaveCSS('filter', /invert/);
	await page.reload();
	await expect(root).toHaveAttribute('data-theme', 'dark');
	await button.click();
	await expect(root).toHaveAttribute('data-theme', 'light');
	await page.emulateMedia({ colorScheme: 'dark' });
	await expect(root).toHaveAttribute('data-theme', 'dark');
});

test('keeps a selected reference when text is typed', async ({ page }) => {
	const { body, problems } = await openExample(page);
	const paragraph = body.locator('p', { hasText: 'was added this way' });
	const reference = paragraph.locator('[data-kind="crossReference"]');
	const session = await page.context().newCDPSession(page);
	// A keyboard, then the two ways in which keyboards on a screen enter text.
	for (const [text, type] of [
		['typed', () => page.keyboard.type('typed')],
		['inserted', () => page.keyboard.insertText('inserted')],
		[
			'composed',
			async () => {
				for (const text of ['com', 'composed'])
					await session.send('Input.imeSetComposition', {
						text,
						selectionStart: text.length,
						selectionEnd: text.length
					});
				await session.send('Input.insertText', { text: 'composed' });
			}
		]
	] as const) {
		await reference.click();
		await expect(reference).toHaveClass(/ProseMirror-selectednode/);
		await type();
		await expect(reference).toHaveCount(1);
		// An invisible character for the cursor follows the reference.
		await expect(paragraph).toContainText(']\u2060' + text);
		expect((await paragraph.textContent())!.split(text)).toHaveLength(2);
	}
	await reference.click();
	await page.keyboard.press('Backspace');
	await expect(reference).toHaveCount(0);
	await page.keyboard.press('Control+z');
	await expect(reference).toHaveCount(1);
	expect(problems).toEqual([]);
});

test('drags a reference from the arrow in the outline', async ({ page }) => {
	await page.addInitScript(() => {
		DataTransfer.prototype.setDragImage = (image, x) =>
			(document.documentElement.dataset.ghost = x + ' ' + image.textContent);
	});
	const { body, problems } = await openExample(page);
	await page.getByRole('tab', { name: 'Outline' }).click();
	const paragraph = body.locator('p', { hasText: 'switch to the preview to view' });
	await page
		.getByRole('button', { name: 'Insert reference to Figure 1' })
		.dragTo(paragraph, { targetPosition: { x: 120, y: 12 } });
	const reference = paragraph.locator('[data-kind="crossReference"]');
	await expect(reference).toHaveCount(1);
	await expect(reference).toHaveAttribute('data-reference-title', '[Figure 1]');
	await expect(page.locator('html')).toHaveAttribute('data-ghost', /^12\s+Figure 1\s+This frog/);
	expect(problems).toEqual([]);
});

test('can be installed and works without a connection', async ({ page, context }) => {
	await openExample(page);
	await page.getByRole('tab', { name: 'Files' }).click();
	await expect(page.getByText('TypstDocs is ready to use offline.')).toBeVisible();
	const session = await context.newCDPSession(page);
	const { installabilityErrors } = await session.send('Page.getInstallabilityErrors');
	// Playwright's windows are private, where browsers do not install apps.
	expect(installabilityErrors.filter(({ errorId }) => errorId !== 'in-incognito')).toEqual([]);

	await context.setOffline(true);
	const { body, problems } = await openExample(page);
	await body.locator('[data-kind="abstract"]').click();
	await page.keyboard.type('Offline. ');
	await expect(body.locator('[data-kind="equation"] img').first()).toBeVisible();
	await page.getByRole('button', { name: 'Switch to preview' }).click();
	const [pdf] = await Promise.all([
		page.waitForEvent('download'),
		page.getByRole('button', { name: 'Download', exact: true }).click()
	]);
	expect((await readFile(await pdf.path())).subarray(0, 4).toString()).toBe('%PDF');
	expect(problems).toEqual([]);
});

test('downloads an update, then saves and starts it from the only window', async ({
	page,
	context
}, testInfo) => {
	const site = testInfo.outputPath('site');
	const address = 'http://127.0.0.1:4175/TypstDocs/';
	await cp('dist/web', site, { recursive: true });
	const server = spawn('node', ['scripts/serve-web.ts', '4175', site]);
	try {
		await once(server.stdout, 'data');
		await page.goto(address);
		await expect(page.getByText('TypstDocs is ready to use offline.')).toBeVisible();
		await page.reload();
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		await expect(page.getByText('Update now')).toHaveCount(0);

		// Publishes a version with another page and one more file. Chrome also checks for updates by
		// itself, so the new service worker must appear last and complete.
		const next = testInfo.outputPath('next');
		await cp('dist/web', next, { recursive: true });
		const index = await readFile(next + '/index.html', 'utf8');
		await writeFile(next + '/index.html', index.replace('<html', '<html data-new'));
		await writeFile(next + '/extra.bin', Buffer.alloc(20_000_000, 7));
		await copyFile('pwa/service-worker.js', next + '/service-worker.js');
		execFileSync('node', ['scripts/write-service-worker.ts', next]);
		for (const file of ['index.html', 'extra.bin', 'service-worker.js'])
			await rename(next + '/' + file, site + '/' + file);
		await page.evaluate(() => {
			const seen: string[] = [];
			Object.assign(window, { seen });
			new MutationObserver(() => {
				const text = /Downloading update…\s+\d+%/.exec(document.body.textContent)?.[0];
				if (text) seen.push(text);
			}).observe(document.body, { childList: true, characterData: true, subtree: true });
			document.dispatchEvent(new Event('visibilitychange'));
		});
		const update = page.getByRole('button', { name: 'Update now' });
		await expect(update).toBeVisible();
		await expect(page.getByText('Update ready in Files')).toBeVisible();
		const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
		expect(new Set(seen).size).toBeGreaterThan(1);

		const other = await context.newPage();
		await other.goto(address);
		await expect(other.locator('html')).not.toHaveAttribute('data-new');
		await update.click();
		await expect(page.getByText('Close the other TypstDocs windows and tabs first.')).toBeVisible();
		await other.close();

		await body.locator('[data-kind="abstract"]').click();
		await page.keyboard.type('Kept. ');
		await update.click();
		await expect(page.locator('html')).toHaveAttribute('data-new');
		await expect(body.locator('[data-kind="abstract"]')).toContainText('Kept.');
		await expect(body).toBeEditable();
		await expect(update).toHaveCount(0);
	} finally {
		server.kill();
	}
});

// Stands in for the folder picker, which tests cannot operate, with a folder that the browser
// keeps for the site. It has the same interface as a folder of the device.
async function offerFolder(page: Page) {
	await page.addInitScript(() => {
		const pick = async () => {
			const root = await navigator.storage.getDirectory();
			return root.getDirectoryHandle('Thesis', { create: true });
		};
		Object.assign(window, { showDirectoryPicker: pick });
		const state = () =>
			Promise.resolve(sessionStorage.getItem('locked') === 'yes' ? 'prompt' : 'granted');
		Object.assign(FileSystemHandle.prototype, {
			queryPermission: state,
			requestPermission: () => {
				sessionStorage.removeItem('locked');
				return Promise.resolve('granted');
			}
		});
	});
}

async function device(page: Page, change?: Record<string, string>) {
	return page.evaluate(async (files) => {
		const root = await (
			await navigator.storage.getDirectory()
		).getDirectoryHandle('Thesis', { create: true });
		for (const [path, text] of Object.entries(files ?? {})) {
			let folder = root;
			const names = path.split('/');
			for (const name of names.slice(0, -1))
				folder = await folder.getDirectoryHandle(name, { create: true });
			const stream = await (
				await folder.getFileHandle(names.at(-1)!, { create: true })
			).createWritable();
			await stream.write(text);
			await stream.close();
		}
		const found: Record<string, string> = {};
		async function walk(folder: FileSystemDirectoryHandle, prefix: string) {
			for await (const entry of folder.values()) {
				if (entry.kind === 'directory') await walk(entry, prefix + entry.name + '/');
				else found[prefix + entry.name] = await (await entry.getFile()).text();
			}
		}
		await walk(root, '');
		return found;
	}, change);
}

test('shows that a browser cannot open a folder', async ({ page }) => {
	await page.addInitScript(() => Reflect.deleteProperty(window, 'showDirectoryPicker'));
	await openExample(page);
	const button = page.getByRole('button', { name: 'Open a folder', exact: true });
	await expect(button).toBeDisabled();
	await expect(button).toHaveAttribute('title', 'Not available in this browser');
});

test('edits the files in a folder of the device', async ({ page }) => {
	await offerFolder(page);
	page.on('dialog', (dialog) => void dialog.accept());
	const { body, problems } = await openExample(page);
	const example = await readFile('example/example.typdoc', 'utf8');
	await device(page, {
		'paper.typdoc': example,
		'frog.svg': await readFile('example/frog.svg', 'utf8'),
		'sample.bib': await readFile('example/sample.bib', 'utf8'),
		'notes/old/plan.txt': 'Plan',
		'.git/config': 'git',
		'.paper.typdoc.lock': ''
	});
	const files = page.getByRole('complementary', { name: 'Left sidebar' });
	const button = (name: string) => files.getByRole('button', { name, exact: true });
	await button('Open a folder').click();
	await expect(page.getByText('Stored in a folder on this device')).toBeVisible();
	await expect(button('Thesis')).toBeVisible();
	await expect(button('.git')).toHaveCount(0);
	await expect(button('.paper.typdoc.lock')).toHaveCount(0);
	await expect(button('Download everything')).toHaveCount(0);

	// Saves into the file, and shows its images and references.
	await button('paper.typdoc').click();
	await expect(body).toBeEditable();
	await expect(body.locator('[data-kind="bibliography"]').getByRole('listitem')).toContainText(
		'Typst'
	);
	await body.locator('[data-kind="abstract"]').click();
	await page.keyboard.type('On the device. ');
	await expect(page.getByText('Saved', { exact: true })).toBeVisible();
	await expect.poll(async () => (await device(page))['paper.typdoc']).toContain('On the device.');

	// Follows changes that another program makes.
	const saved = (await device(page))['paper.typdoc'];
	await device(page, { 'paper.typdoc': saved.replace('On the device.', 'Synced.') });
	await page.evaluate(() => window.dispatchEvent(new Event('focus')));
	await expect(body.locator('[data-kind="abstract"]')).toContainText('Synced.');

	// Does not overwrite them when both sides changed.
	await device(page, { 'paper.typdoc': example });
	await body.locator('[data-kind="abstract"]').click();
	await page.keyboard.type('Conflict. ');
	const conflict = page.getByRole('alert').filter({ hasText: 'changed somewhere else' });
	await expect(conflict).toBeVisible();
	expect((await device(page))['paper.typdoc']).toBe(example);

	// Keeps the edits, and the other version as a manuscript of its own.
	const others = files.getByRole('button', { name: /^paper \(other version .*\)\.typdoc$/ });
	await conflict.getByRole('button', { name: 'Keep mine' }).click();
	await expect(conflict).toHaveCount(0);
	await expect(others).toHaveCount(1);
	const mine = await device(page);
	expect(mine['paper.typdoc']).toContain('Conflict.');
	expect(mine[(await others.textContent())!.trim()]).toBe(example);

	// Loads the other version, and keeps the edits as a draft.
	await device(page, { 'paper.typdoc': example });
	await body.locator('[data-kind="abstract"]').click();
	await page.keyboard.type('Second. ');
	await conflict.getByRole('button', { name: 'Use the other version' }).click();
	await expect(conflict).toHaveCount(0);
	await expect(body.locator('[data-kind="abstract"]')).toHaveText('Your abstract.');
	expect((await device(page))['paper.typdoc']).toBe(example);
	await page.getByRole('button', { name: 'Restore draft' }).click();
	await expect(body.locator('[data-kind="abstract"]')).toContainText('Second.');
	await expect.poll(async () => (await device(page))['paper.typdoc']).toContain('Second.');
	await expect(others).toHaveCount(1);
	await button('Refresh files').click();
	await page.getByLabel('Close paper.typdoc').click();
	await expect(page.getByLabel('Close paper.typdoc')).toHaveCount(0);

	// Moves and deletes by copying.
	await button('notes').click({ button: 'right' });
	await button('Rename').click();
	await files.getByLabel('New name').fill('texts');
	await files.getByLabel('New name').press('Enter');
	await expect(button('texts')).toBeVisible();
	await expect(button('notes')).toHaveCount(0);
	expect((await device(page))['texts/old/plan.txt']).toBe('Plan');
	await button('sample.bib').click({ button: 'right' });
	await button('Rename').click();
	await files.getByLabel('New name').fill('FROG.svg');
	await files.getByLabel('New name').press('Enter');
	await expect(files.getByRole('alert')).toHaveText('That name already exists.');
	await button('Cancel').click();
	await button('texts').click({ button: 'right' });
	await button('Delete').click();
	await expect(button('texts')).toHaveCount(0);
	const left = await device(page);
	const visible = Object.keys(left).filter((path) => !/^\.|other version/.test(path));
	expect(visible.toSorted()).toEqual(['frog.svg', 'paper.typdoc', 'sample.bib']);
	const trashed = Object.keys(left).find((path) => path.endsWith('/texts/old/plan.txt'));
	expect(trashed).toMatch(/^\.typstdocs-trash\//);
	expect(left['.git/config']).toBe('git');
	expect(problems).toEqual([]);
});

test('asks for the folder again, and returns to the storage of the browser', async ({ page }) => {
	await offerFolder(page);
	const { body } = await openExample(page);
	const manuscript = await readFile('example/example.typdoc', 'utf8');
	await device(page, { 'paper.typdoc': manuscript });
	await body.locator('[data-kind="abstract"]').click();
	await page.keyboard.type('In the browser. ');
	const files = page.getByRole('complementary', { name: 'Left sidebar' });
	await files.getByRole('button', { name: 'Open a folder' }).click();
	await files.getByRole('button', { name: 'paper.typdoc' }).click();
	await expect(body).toBeEditable();

	await page.evaluate(() => sessionStorage.setItem('locked', 'yes'));
	await page.goto('./');
	await expect(page.getByRole('heading', { name: 'Continue in “Thesis”' })).toBeVisible();
	await expect(body).toHaveCount(0);
	await page.getByRole('button', { name: 'Open the folder' }).click();
	await expect(body).toBeEditable();
	await expect(page.getByLabel('Close paper.typdoc')).toBeVisible();

	await files.getByRole('button', { name: 'Use browser storage' }).click();
	await expect(page.getByLabel('Close example.typdoc')).toBeVisible();
	await expect(body.locator('[data-kind="abstract"]')).toContainText('In the browser.');
	await expect(page.getByText('Stored in this browser')).toBeVisible();
	expect(await device(page)).toEqual({ 'paper.typdoc': manuscript });
});

test('uploads a folder without the files of Git', async ({ page }, testInfo) => {
	const folder = testInfo.outputPath('Thesis');
	for (const name of ['images', '.git']) await mkdir(folder + '/' + name, { recursive: true });
	for (const name of ['notes.typ', 'images/plot.svg', '.git/config'])
		await writeFile(folder + '/' + name, 'text');
	await openExample(page);
	await page.getByLabel('Folder to upload').setInputFiles(folder);
	const file = (name: string) => page.getByRole('button', { name, exact: true });
	await file('Thesis').click();
	await expect(file('notes.typ')).toBeVisible();
	await expect(file('images')).toBeVisible();
	await expect(file('.git')).toHaveCount(0);

	async function save(name: string) {
		await file(name).click({ button: 'right' });
		const [download] = await Promise.all([page.waitForEvent('download'), file('Download').click()]);
		return {
			name: download.suggestedFilename(),
			text: await readFile(await download.path(), 'latin1')
		};
	}
	expect(await save('notes.typ')).toEqual({ name: 'notes.typ', text: 'text' });
	const archive = await save('Thesis');
	expect(archive.name).toBe('Thesis.zip');
	expect(archive.text).toMatch(/^PK/);
	for (const name of ['Thesis/notes.typ', 'Thesis/images/plot.svg'])
		expect(archive.text).toContain(name);
});

test('removes the example files unless they were edited', async ({ page }) => {
	page.on('dialog', (dialog) => void dialog.accept());
	const { body } = await openExample(page);
	const remove = page.getByRole('button', { name: 'Remove example files' });
	const example = page
		.getByRole('complementary', { name: 'Left sidebar' })
		.getByRole('button', { name: 'example.typdoc', exact: true });
	await expect(remove).toBeVisible();
	await body.locator('[data-kind="abstract"]').click();
	await page.keyboard.type('Mine. ');
	await expect(page.getByText('Saved', { exact: true })).toBeVisible();
	await remove.click();
	await expect(remove).toHaveCount(0);
	await expect(example).toBeVisible();

	const context = await page.context().browser()!.newContext();
	const other = await context.newPage();
	other.on('dialog', (dialog) => void dialog.accept());
	await other.goto(page.url());
	await expect(other.getByLabel('Manuscript body')).toBeEditable();
	await other.getByRole('button', { name: 'Remove example files' }).click();
	await expect(other.getByText('Empty folder')).toBeVisible();
	await other.goto(new URL('./', page.url()).href);
	await expect(other.getByText('Empty folder')).toBeVisible();
	await expect(other.getByRole('button', { name: 'Remove example files' })).toHaveCount(0);
	await context.close();
});
