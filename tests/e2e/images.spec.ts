import { test, expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';

const svg = (radius: number) =>
	'<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><circle r="' +
	radius +
	'"/></svg>';

function manuscript(...images: string[]) {
	const figures = images.map((src, i) => ({
		type: 'figure',
		attrs: { id: 'f' + i, caption: [], panels: [{ src, width: 100, breakBefore: false }] }
	}));
	return JSON.stringify({
		schemaVersion: 9,
		metadata: { authors: [], language: 'en' },
		publication: { template: 'default', options: { fontSize: 11 } },
		content: {
			type: 'doc',
			content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Text' }] }, ...figures]
		}
	});
}

let folder = '';
test.beforeEach(async () => {
	folder = 'test-' + randomUUID();
	await mkdir(folder + '/plots', { recursive: true });
});
test.afterEach(async ({ page }) => {
	await page.goto('about:blank');
	await rm(folder, { recursive: true, force: true });
});

const sources = async (path: string) =>
	[...(await readFile(path, 'utf8')).matchAll(/"src": ?"([^"]*)"/g)].map(([, src]) => src);

// Sends a paste, or a drop at the middle of an element, as another program would cause it.
function send(
	page: Page,
	files: { name: string; type: string; text: string }[],
	{ html = '', onto = '' } = {}
) {
	return page.getByLabel('Manuscript body').evaluate(
		(body, { files, html, onto }) => {
			const data = new DataTransfer();
			for (const { name, type, text } of files) data.items.add(new File([text], name, { type }));
			if (html) data.setData('text/html', html);
			const options = { bubbles: true, cancelable: true };
			if (!onto) {
				body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, ...options }));
				return;
			}
			const target = body.querySelector(onto)!;
			const box = target.getBoundingClientRect();
			const [clientX, clientY] = [box.left + box.width / 2, box.bottom - 2];
			for (const type of ['dragover', 'drop'])
				target.dispatchEvent(
					new DragEvent(type, { dataTransfer: data, clientX, clientY, ...options })
				);
		},
		{ files, html, onto }
	);
}

const loaded = (page: Page) =>
	page
		.getByLabel('Manuscript body')
		.locator('figure img')
		.evaluateAll((images: HTMLImageElement[]) => images.map((image) => image.naturalWidth > 0));

test('pastes and drops images from other programs beside the manuscript', async ({ page }) => {
	const path = folder + '/paper.typdoc';
	await writeFile(path, manuscript());
	await writeFile(folder + '/here.svg', svg(3));
	await page.goto('/?open=' + path);
	const body = page.getByLabel('Manuscript body');
	await body.getByText('Text').click();
	await page.keyboard.press('End');

	const picture = (radius: number) => ({
		name: 'image.svg',
		type: 'image/svg+xml',
		text: svg(radius)
	});
	await send(page, [picture(1)], { html: '<meta><img src="https://example.com/a.svg">' });
	await expect(body.locator('figure')).toHaveCount(1);
	await send(page, [picture(2)]);
	await expect(body.locator('figure')).toHaveCount(2);
	await page.keyboard.type('Below');
	await expect(body.locator('figure + figure + p')).toHaveText('Below');

	// Word processors add a picture of copied text.
	await send(page, [picture(9)], { html: '<p>Words</p>' });
	await expect(body.locator('figure + p')).toHaveText('BelowWords');
	await expect(body.locator('figure')).toHaveCount(2);

	// A drop on a figure joins it. A file that is already there is not copied.
	const named = (name: string, radius: number) => ({ ...picture(radius), name });
	await send(page, [named('here.svg', 3), named('here.svg', 4)], { onto: 'figure img' });
	await expect(body.locator('figure').first().locator('img')).toHaveCount(3);
	await send(page, [named('new.svg', 5)], { onto: 'p' });
	await expect(body.locator('p + figure').first().locator('img')).toHaveCount(1);
	await expect.poll(() => loaded(page)).toEqual(Array(5).fill(true));

	await send(page, [{ name: 'a.tiff', type: 'image/tiff', text: '' }]);
	await expect(page.getByRole('alert')).toContainText('Use a PNG');
	await page.getByRole('button', { name: 'Dismiss' }).click();
	await expect(page.getByRole('alert')).toHaveCount(0);

	await expect(page.getByRole('status')).toHaveText('Saved');
	const files = (await readdir(folder)).filter((name) => name.endsWith('.svg')).sort();
	const [first, second] = files.filter((name) => name.startsWith('pasted-'));
	expect(files).toEqual(['here-2.svg', 'here.svg', 'new.svg', first, second]);
	expect(first).toMatch(/^pasted-\d{4}-\d\d-\d\d-1\.svg$/);
	expect(await readFile(folder + '/' + second, 'utf8')).toBe(svg(2));
	expect(await sources(path)).toEqual(['new.svg', first, 'here.svg', 'here-2.svg', second]);
});

test('updates open and closed manuscripts when an image or its folder moves', async ({ page }) => {
	const [open, closed] = [folder + '/open.typdoc', folder + '/closed.typdoc'];
	await writeFile(folder + '/dot.svg', svg(5));
	for (const path of [open, closed]) await writeFile(path, manuscript('dot.svg'));
	await writeFile(folder + '/broken.typdoc', '{');
	await page.goto('/?open=' + open);
	const body = page.getByLabel('Manuscript body');
	await body.getByText('Text').click();
	await page.keyboard.press('End');
	await page.keyboard.type(' typed');

	const files = page.getByRole('complementary', { name: 'Left sidebar' });
	const entry = (path: string) => files.locator('[data-path="' + path + '"]');
	await entry(folder).click();
	await entry(folder + '/dot.svg').dragTo(entry(folder + '/plots'));
	await expect(entry(folder + '/plots/dot.svg')).toBeVisible();
	for (const path of [open, closed])
		await expect.poll(() => sources(path)).toEqual(['plots/dot.svg']);
	expect(await readFile(open, 'utf8')).toContain('Text typed');
	await expect.poll(() => loaded(page)).toEqual([true]);

	// Undoing the text keeps the new path.
	await body.getByText('Text typed').click();
	await page.keyboard.press('Control+z');
	await expect(body.locator('p').first()).toHaveText('Text');
	await expect(body.locator('figure img')).toHaveAttribute('alt', 'plots/dot.svg');

	await entry(folder + '/plots').click({ button: 'right' });
	await files.getByRole('button', { name: 'Rename', exact: true }).click();
	await page.keyboard.type('figures');
	await page.keyboard.press('Enter');
	await expect(entry(folder + '/figures')).toBeVisible();
	for (const path of [open, closed])
		await expect.poll(() => sources(path)).toEqual(['figures/dot.svg']);
	await expect(files.getByRole('alert')).toHaveCount(0);
	// No lock stays behind.
	await page.getByLabel('Close ' + open).click();
	await expect
		.poll(async () => (await readdir(folder)).filter((name) => name.endsWith('.lock')))
		.toEqual([]);
});

test('refuses to move an image while another window edits its manuscript', async ({
	page,
	context
}) => {
	const path = folder + '/paper.typdoc';
	await writeFile(folder + '/dot.svg', svg(5));
	await writeFile(path, manuscript('dot.svg'));
	const other = await context.newPage();
	await other.goto('/?open=' + path);
	await expect(other.getByLabel('Manuscript body')).toBeEditable();
	await page.goto('/?open=' + folder + '/dot.svg');
	const files = page.getByRole('complementary', { name: 'Left sidebar' });
	const entry = (name: string) => files.locator('[data-path="' + name + '"]');
	await entry(folder).click();
	await entry(folder + '/dot.svg').dragTo(entry(folder + '/plots'));
	await expect(files.getByRole('alert')).toContainText('in the other window');
	expect(await readdir(folder + '/plots')).toEqual([]);
	expect(await sources(path)).toEqual(['dot.svg']);
	await other.close();
});

test('offers the new place of an image that another program moved', async ({ page }) => {
	const path = folder + '/paper.typdoc';
	const image = randomUUID() + '.svg';
	await writeFile(folder + '/' + image, svg(5));
	await writeFile(path, manuscript(image));
	await rename(folder + '/' + image, folder + '/plots/' + image);
	await page.goto('/?open=' + path);
	const body = page.getByLabel('Manuscript body');
	await expect(body.getByRole('alert')).toContainText(image + ' is missing.');
	await body.getByRole('button', { name: 'Use ' + folder + '/plots/' + image }).click();
	await expect.poll(() => loaded(page)).toEqual([true]);
	await expect(body.getByRole('alert')).toHaveCount(0);
	await expect.poll(() => sources(path)).toEqual(['plots/' + image]);
});
