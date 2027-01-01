import { expect, test, type Page } from './test.js';
import { randomUUID } from 'node:crypto';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { cite, figure, manuscript, paragraph, table, title, words } from './manuscript.js';

let path: string;
test.beforeEach(() => void (path = 'test-' + randomUUID() + '.typdoc'));
test.afterEach(() => rm(path, { force: true }));

const equation = (source: string) => ({ type: 'inlineEquation', attrs: { source } });
const block = (source: string) => ({ type: 'equation', attrs: { id: 'sum', source } });
const note = (text: string) => ({ type: 'footnote', attrs: { note: [words(text)] } });
const code = (text: string) => ({ type: 'codeBlock', content: [words(text)] });

async function open(page: Page, content: object[], authors?: object[][]) {
	await writeFile(path, manuscript(content, 'preprint', authors));
	await page.goto('/?open=' + path);
	const body = page.getByLabel('Manuscript body');
	await expect(body).toBeEditable();
	return body;
}

type Saved = { type: string; attrs?: Record<string, unknown>; content?: Saved[]; text?: string };
async function blocks() {
	const { content } = JSON.parse(await readFile(path, 'utf8')) as { content: Saved };
	return content.content!;
}
const types = async () => (await blocks()).map(({ type }) => type);

async function paste(page: Page, html: string) {
	await page.evaluate((html) => {
		const clipboardData = new DataTransfer();
		clipboardData.setData('text/html', html);
		const event = { clipboardData, bubbles: true, cancelable: true };
		document.activeElement!.dispatchEvent(new ClipboardEvent('paste', event));
	}, html);
}

test('joins a paragraph into the title or code without losing its citations', async ({ page }) => {
	const items = [words('See '), cite('ada'), words(' and '), equation('x^2'), note('In May.')];
	const text = 'See @ada and $x^2$#footnote[In May.]';
	const body = await open(page, [
		title('Frogs'),
		paragraph(...items),
		code('x = 1'),
		paragraph(...items)
	]);
	await body.locator(':scope > p').first().click();
	await page.keyboard.press('Home');
	await page.keyboard.press('Backspace');
	await expect(body.locator('[data-kind="title"]')).toHaveText('Frogs' + text);
	// A single undo brings the items back.
	await page.keyboard.press('Control+z');
	await expect(body.locator('[data-kind="title"]')).toHaveText('Frogs');
	await expect(body.locator('[data-kind="citation"], [data-kind="footnote"]')).toHaveCount(4);
	await body.locator('[data-kind="title"]').click();
	await page.keyboard.press('End');
	await page.keyboard.press('Delete');
	await expect(body.locator('[data-kind="title"]')).toHaveText('Frogs' + text);
	await body.locator(':scope > p').click();
	await page.keyboard.press('Home');
	await page.keyboard.press('Backspace');
	await expect(body.locator('pre')).toHaveText('x = 1' + text);
});

test('keeps a selected figure or block equation while typing', async ({ page }) => {
	const body = await open(page, [figure('Calls'), block('a = b'), paragraph(words('Text'))]);
	await page.getByRole('tab', { name: 'Outline' }).click();
	await page.locator('.outline-target').first().click();
	await expect(body.locator('[data-kind="figure"]')).toHaveClass(/ProseMirror-selectednode/);
	await page.keyboard.type('abc');
	await body.locator('[data-kind="equation"]').click();
	await expect(page.getByLabel('Typst math')).toBeVisible();
	await page.keyboard.type('abc');
	await expect(body.locator('[data-kind="figure"]')).toContainText('Calls');
	await expect(body.locator('[data-kind="equation"]')).toHaveCount(1);
	await expect(body.locator(':scope > p')).toHaveText(['Text']);
	// The keys that delete a block still do.
	await page.keyboard.press('Delete');
	await expect(body.locator('[data-kind="equation"]')).toHaveCount(0);
});

test('puts blocks that are added in a table cell below the table', async ({ page }) => {
	const body = await open(page, [table('Counts', ['North', '12']), paragraph(words('Text'))]);
	const cell = body.locator('td').first();
	await cell.click();
	await page.getByRole('tab', { name: 'Elements' }).click();
	const pane = page.getByRole('complementary', { name: 'Right sidebar' });
	await pane.getByRole('button', { name: 'Figure', exact: true }).click();
	await cell.click();
	await page.getByRole('button', { name: 'Insert table' }).click();
	await cell.click();
	await paste(page, '<ul><li>One</li><li>Two</li></ul>');
	await expect.poll(types).toEqual(['table', 'bulletList', 'table', 'figure', 'paragraph']);
	await expect(body.locator('table').first().locator('td')).toHaveText(['North', '12']);
	// Text goes into the cell.
	await cell.click();
	await page.keyboard.press('End');
	await paste(page, '<p>ern</p>');
	await expect(cell).toHaveText('Northern');
});

test('moves a selected block equation past its card', async ({ page }) => {
	const lines = ['One', 'Two', 'Three'].map((text) => paragraph(words(text)));
	const body = await open(page, [block('a = b'), ...lines]);
	const dragged = body.locator('[data-kind="equation"]');
	await dragged.click();
	const card = page.getByRole('group', { name: 'Equation', exact: true });
	await expect(card).toBeVisible();
	const from = (await dragged.boundingBox())!;
	const to = (await body.getByText('Two').boundingBox())!;
	await page.mouse.move(from.x + 80, from.y + from.height / 2);
	await page.mouse.down();
	await page.mouse.move(from.x + 84, from.y + from.height / 2 + 4, { steps: 2 });
	await expect(card).toBeHidden();
	await page.mouse.move(to.x + 20, to.y + to.height - 2, { steps: 5 });
	await page.mouse.up();
	await expect.poll(types).toEqual(['paragraph', 'paragraph', 'equation', 'paragraph']);
	expect((await blocks())[2].attrs!.source).toBe('a = b');
	await expect(card).toBeVisible();
});

test('keeps Tab in the text', async ({ page }) => {
	const content = [
		{ type: 'authors' },
		paragraph(words('Text')),
		table('Counts', ['North', '12']),
		code('if x:')
	];
	const body = await open(page, content, [[words('Ada')]]);
	await body.getByText('Text').click();
	await page.keyboard.press('End');
	for (const key of ['Tab', 'Shift+Tab']) await page.keyboard.press(key);
	await page.keyboard.type(' here');
	await expect(body.locator(':scope > p').first()).toHaveText('Text here');
	await body.locator('td').last().click();
	await page.keyboard.press('Tab');
	await page.keyboard.type('South');
	await expect(body.locator('td')).toHaveText(['North', '12', 'South', '']);
	await body.locator('pre').click();
	await page.keyboard.press('End');
	await page.keyboard.press('Tab');
	await page.keyboard.type('y');
	await expect.poll(async () => (await blocks())[3].content?.[0].text).toBe('if x:\ty');
	await expect(body.getByLabel('Authors')).toHaveText('Ada');
	// A caption is left like with Enter.
	await body.getByLabel('Table caption').click();
	await page.keyboard.press('Shift+Tab');
	await expect(body.getByLabel('Table caption')).toBeFocused();
	await page.keyboard.press('Tab');
	await expect(body).toBeFocused();
});

test('continues after an equation with Tab', async ({ page }) => {
	const body = await open(page, [
		paragraph(words('Here '), equation('x'), words(' ends')),
		block('y')
	]);
	const math = page.getByLabel('Typst math');
	await body.locator('[data-kind="inlineEquation"]').click();
	await math.press('End');
	await page.keyboard.type('^2');
	await page.keyboard.press('Tab');
	await page.keyboard.type(' it');
	await expect
		.poll(async () => (await blocks())[0].content)
		.toEqual([words('Here '), equation('x^2'), words(' it ends')]);
	await body.locator('[data-kind="equation"]').click();
	await math.press('Tab');
	await page.keyboard.type('Below');
	await expect(body.locator('[data-kind="equation"] + p')).toHaveText('Below');
});

test('undoes line breaks and brackets in the source of an equation', async ({ page }) => {
	const body = await open(page, [block('a + b')]);
	await body.locator('[data-kind="equation"]').click();
	const math = page.getByLabel('Typst math');
	await math.press('Control+End');
	await math.press('Shift+Enter');
	await expect(math).toHaveValue('a + b \\\n');
	await math.press('Control+z');
	await expect(math).toHaveValue('a + b');
	await math.press('Control+a');
	await page.keyboard.type('(');
	await expect(math).toHaveValue('(a + b)');
	await expect.poll(async () => (await blocks())[0].attrs!.source).toBe('(a + b)');
	await math.press('Control+z');
	await expect(math).toHaveValue('a + b');
	await expect.poll(async () => (await blocks())[0].attrs!.source).toBe('a + b');
});

test('returns to the text when undo removes a footnote', async ({ page }) => {
	const body = await open(page, [paragraph(words('Frogs'))]);
	await body.getByText('Frogs').click();
	await page.keyboard.press('End');
	await page.getByRole('button', { name: 'Insert footnote' }).click();
	await expect(page.getByLabel('Footnote text')).toBeFocused();
	await page.keyboard.type('May');
	const footnote = body.locator('[data-kind="footnote"]');
	await expect(async () => {
		await page.keyboard.press('Control+z');
		await expect(footnote).toHaveCount(0, { timeout: 100 });
	}).toPass();
	await expect(body).toBeFocused();
	await page.keyboard.press('Control+Shift+z');
	await expect(footnote).toHaveCount(1);
});

test('adds a reference to a caption whose text is all selected', async ({ page }) => {
	const body = await open(page, [figure('Calls')]);
	const caption = body.getByLabel('Figure caption');
	await caption.click();
	await page.keyboard.press('Control+a');
	await page.getByRole('button', { name: 'Insert a reference to this figure' }).click();
	await expect(caption.locator('[data-kind="crossReference"]')).toHaveCount(1);
	await expect(caption).toContainText('Calls');
});

test('reads merged cells and captions of pasted tables', async ({ page }) => {
	const body = await open(page, [paragraph(words('Text'))]);
	await body.getByText('Text').click();
	await page.keyboard.press('End');
	await paste(
		page,
		'<table><caption> Frogs  per pond </caption><tr><th colspan="2">Frogs</th><th>Ponds</th></tr>' +
			'<tr><td rowspan="2">green</td><td>brown</td><td>north</td></tr>' +
			'<tr><td>grey</td><td>south</td></tr></table>'
	);
	const rows = body.locator('table tr');
	await expect(rows.nth(0).locator('th')).toHaveText(['Frogs', '', 'Ponds']);
	await expect(rows.nth(1).locator('td')).toHaveText(['green', 'brown', 'north']);
	await expect(rows.nth(2).locator('td')).toHaveText(['', 'grey', 'south']);
	await expect(body.getByLabel('Table caption')).toHaveText('Frogs per pond');
	await expect(body.locator('table')).toHaveCount(1);
});
