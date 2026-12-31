import { expect, test } from './test.js';
import { randomUUID } from 'node:crypto';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { createManuscript } from './manuscript.js';

test('undoes author names together with other edits', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await page.goto('/');
		await createManuscript(page, path);
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		await page.getByRole('tab', { name: 'Elements' }).click();
		await page.getByRole('button', { name: 'Authors', exact: true }).click();
		const authors = page.getByRole('textbox', { name: 'Authors', exact: true });
		await authors.click();
		await page.keyboard.type('Ada');
		// Typing after a pause is a separate undo step.
		await page.clock.setFixedTime(Date.now() + 1000);
		await page.keyboard.type(' Lovelace');
		await expect(authors).toHaveText('Ada Lovelace');
		const undo = page.getByRole('button', { name: 'Undo', exact: true });
		await undo.click();
		await expect(authors).toHaveText('Ada');
		await undo.click();
		await expect(authors).toHaveText('');
		await page.getByRole('button', { name: 'Redo', exact: true }).click();
		await expect(authors).toHaveText('Ada');
		await authors.press('Control+Shift+z');
		await expect(authors).toHaveText('Ada Lovelace');
		await authors.press('Control+z');
		await expect(authors).toHaveText('Ada');
		await expect(page.getByRole('status')).toHaveText('Saved');
		expect(await readFile(path, 'utf8')).toContain('"Ada"');

		// Names are saved without any other edit.
		await page.reload();
		await expect(authors).toHaveText('Ada');
		await authors.fill('Grace');
		await expect.poll(() => readFile(path, 'utf8')).toContain('"Grace"');
		await expect(page.getByRole('status')).toHaveText('Saved');
		await authors.press('Control+z');
		await expect.poll(() => readFile(path, 'utf8')).toContain('"Ada"');
	} finally {
		await rm(path, { force: true });
	}
});

test('comments on selected text in the margin and hides comments', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	const saved = async () => readFile(path, 'utf8');
	try {
		await page.setViewportSize({ width: 1500, height: 800 });
		await page.goto('/');
		await createManuscript(page, path);
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		await body.click();
		await page.keyboard.type('Some words to discuss here');
		const counts = page.getByRole('contentinfo').getByLabel('Manuscript counts');
		await expect(counts).toHaveText('5 words · 26 characters');
		const add = page.getByRole('button', { name: 'Comment on the selected text' });
		await expect(add).toHaveCount(0);
		for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+ArrowLeft');
		await expect(counts).toHaveText('1 word · 5 characters selected');
		await add.click();
		const card = page.locator('[data-card]');
		const field = card.getByLabel('Comment', { exact: true });
		await expect(field).toBeFocused();
		await page.keyboard.type('Is this right?');
		const marked = body.locator('[data-comment]');
		await expect(marked).toHaveText(' here');
		const boxes = async () => [(await card.boundingBox())!, (await marked.boundingBox())!];
		await expect
			.poll(async () => {
				const [box, text] = await boxes();
				const sheet = (await page.locator('.sheet').boundingBox())!;
				return box.x >= sheet.x + sheet.width && Math.abs(box.y - text.y) < 4;
			})
			.toBe(true);
		await expect(page.locator('.layer > svg path')).toHaveCount(1);
		await expect.poll(saved).toContain('Is this right?');

		await page.getByRole('tab', { name: 'Comments' }).click();
		const pane = page.getByRole('complementary', { name: 'Right sidebar' });
		const shown = pane.getByLabel('Show comments on the page');
		await expect(pane.getByRole('listitem')).toContainText('Is this right?');
		await shown.uncheck();
		await expect(card).toHaveCount(0);
		await pane.getByLabel('Comment', { exact: true }).fill('Changed');
		await expect.poll(saved).toContain('Changed');
		await expect(marked).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
		await page.reload();
		await expect(marked).toHaveText(' here');
		await expect(card).toHaveCount(0);
		await shown.check();
		await expect(field).toHaveValue('Changed');

		// Deleting the text takes the comment with it, and undo returns both.
		await body.click();
		await page.keyboard.press('Control+a');
		await page.keyboard.press('Delete');
		await expect(card).toHaveCount(0);
		await page.keyboard.press('Control+z');
		await expect(field).toHaveValue('Changed');
		await card.getByRole('button', { name: /^Delete comment/ }).click();
		await expect(marked).toHaveCount(0);
		await expect(body).toContainText('Some words to discuss here');

		// A comment left empty goes away.
		await body.click();
		await page.keyboard.press('Control+a');
		await page.keyboard.press('Control+Alt+m');
		await expect(field).toBeFocused();
		await page.keyboard.press('Escape');
		await expect(marked).toHaveCount(0);
		await expect(body).toBeFocused();
	} finally {
		await rm(path, { force: true });
	}
});

test('edits lists, quotes, code, tables and inline math, then saves and exports', async ({
	page
}) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await page.goto('/');
		await createManuscript(page, path);
		const body = page.getByLabel('Manuscript body');
		await body.click();
		await page.keyboard.type('Sample sample');
		await page.keyboard.press('Control+f');
		await page.getByLabel('Find text').fill('sample');
		await expect(body.locator('.match')).toHaveCount(2);
		await expect(page.getByRole('search')).toContainText('1 of 2');
		await page.getByLabel('Replacement text').fill('result');
		await page.getByRole('button', { name: 'Replace all' }).click();
		await expect(body).toHaveText('result result');
		await page.getByRole('button', { name: 'Close find' }).click();
		await page.getByRole('button', { name: 'Bulleted list' }).click();
		await expect(body.locator('ul li')).toHaveText('result result');
		await page.getByRole('button', { name: 'Numbered list' }).click();
		await expect(body.locator('ol li')).toHaveText('result result');
		await expect(body).toBeFocused();
		await page.keyboard.press('End');
		await page.keyboard.press('Enter');
		await page.keyboard.type('Second item');
		await expect(body.locator('ol li')).toHaveCount(2);
		await page.keyboard.press('Enter');
		await page.keyboard.press('Enter');
		await page.getByRole('button', { name: 'Block quote' }).click();
		await expect(body).toBeFocused();
		await page.keyboard.type('Observation');
		await expect(body.locator('blockquote')).toHaveText('Observation');
		await page.getByRole('button', { name: 'Inline math' }).click();
		await page.getByLabel('Typst math').fill('x^2 + 1');
		await expect(body.getByAltText('x^2 + 1')).toBeVisible();
		await body.locator('blockquote p').click();
		await page.keyboard.press('End');
		await page.keyboard.press('Enter');
		await page.getByRole('button', { name: 'Block quote' }).click();
		await page.getByRole('button', { name: 'Code block' }).click();
		await expect(body).toBeFocused();
		await page.keyboard.type('x = "#ordinary text"');
		await expect(body.locator('pre')).toHaveText('x = "#ordinary text"');
		await page.keyboard.press('Control+Enter');
		await page.getByRole('button', { name: 'Insert table' }).click();
		await body.locator('th').first().click();
		await page.keyboard.type('Measurement');
		await page.getByLabel('Table actions').selectOption('Add column');
		await page.getByLabel('Table actions').selectOption('Add row');
		await body.getByLabel('Table caption').fill('Lengths');
		await body.getByLabel('Table caption').press('Enter');
		await page.keyboard.type('Longest ');
		await expect(body.locator('tr')).toHaveCount(3);
		await expect(body.locator('tr').first().locator('th')).toHaveCount(3);
		await page.keyboard.press('Control+s');
		await expect(page.getByRole('status')).toHaveText('Saved');
		await page.getByLabel('Close ' + path).click();
		// Closing saves first, and opening the file before that ends would not keep it open.
		await expect(page.getByLabel('Close ' + path)).toHaveCount(0);
		await page.locator('aside').getByRole('button', { name: path }).click();
		await expect(body.locator('ol li')).toHaveCount(2);
		await expect(body.locator('blockquote')).toHaveCount(1);
		await expect(body.locator('th').first()).toHaveText(/Measurement/);
		await expect(body.locator('th').first()).toHaveText(/Longest/);
		await expect(body.getByLabel('Table caption')).toHaveText('Lengths');
		const number = (index: number) =>
			body
				.locator('.table .line')
				.nth(index)
				.evaluate((element) => getComputedStyle(element, '::before').content);
		expect(await number(0)).toBe('"Table 1:"');
		await body.locator('blockquote p').click();
		await page.keyboard.press('Control+Enter');
		await page.getByRole('button', { name: 'Insert table' }).click();
		await expect(body.locator('.table')).toHaveCount(2);
		expect([await number(0), await number(1)]).toEqual(['"Table 1:"', '"Table 2:"']);
		await page.keyboard.press('Control+z');
		await expect(body.locator('.table')).toHaveCount(1);
		expect(await number(0)).toBe('"Table 1:"');
		await body.locator('ol li').last().click();
		await page.getByRole('tab', { name: 'Outline' }).click();
		await page.getByRole('button', { name: 'Insert reference to Table 1' }).click();
		await expect(body.locator('ol [data-reference-title="[Table 1]"]')).toBeVisible();
		await page.getByRole('button', { name: /^Table 1 Lengths/ }).click();
		await expect(page.getByLabel('Table actions')).toBeVisible();
		await page.getByRole('button', { name: 'Switch to preview' }).click();
		await expect(page.getByTitle('PDF preview')).toBeVisible();
		const waiting = page.waitForEvent('download');
		await page.getByLabel('Export format').selectOption('html');
		await page.getByRole('button', { name: 'Download', exact: true }).click();
		const file = await waiting;
		expect(await readFile(await file.path(), 'utf8')).toMatch(
			/<figcaption>Table\s1: Lengths<\/figcaption>[^]*Measurement/
		);
		await page.getByLabel('Close ' + path).click();
	} finally {
		await rm(path, { force: true });
	}
});

test('sets the font size of the editor and the preview from the Document pane', async ({
	page
}) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await page.goto('/');
		await createManuscript(page, path);
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		await expect(body).toHaveCSS('font-size', '16px');
		const size = page.getByLabel('Font size');
		await page.getByRole('tab', { name: 'Document' }).click();
		await size.fill('9');
		await size.press('Enter');
		await expect(body).toHaveCSS('font-size', '12px');
		await size.fill('900');
		await size.press('Enter');
		await expect(size).toHaveValue('9');
		await expect(page.getByRole('status')).toHaveText('Saved');
		await page.reload();
		await expect(body).toHaveCSS('font-size', '12px');
		await page.getByRole('button', { name: 'Switch to preview' }).click();
		await page.getByRole('tab', { name: 'Document' }).click();
		const publishing = page.waitForRequest((request) => request.url().includes('format=pdf'));
		await size.fill('18');
		await size.press('Enter');
		expect((await publishing).postDataJSON()).toMatchObject({
			publication: { options: { fontSize: 18 } }
		});
		await page.getByRole('button', { name: 'Switch to editor' }).click();
		await expect(body).toHaveCSS('font-size', '24px');
	} finally {
		await page.goto('about:blank');
		await rm(path, { force: true });
	}
});

test('moves a list item out with Backspace, then joins it to the list above', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await page.goto('/');
		await createManuscript(page, path);
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		await body.click();
		const items = body.locator('li');
		const line = body.locator(':scope > p');
		await page.getByRole('button', { name: 'Bulleted list' }).click();
		// The editor takes the focus back from the button a moment later.
		await expect(body).toBeFocused();
		await page.keyboard.type('One');
		await page.keyboard.press('Enter');

		// An empty item becomes an empty line at the left, which the next press removes.
		await page.keyboard.press('Backspace');
		await expect(items).toHaveText(['One']);
		await expect(line).toHaveCount(1);
		await page.keyboard.press('Backspace');
		await expect(line).toHaveCount(0);

		// An item with text keeps it, and does not become an item again.
		await page.keyboard.press('Enter');
		await page.keyboard.type('Two');
		await page.keyboard.press('Home');
		await page.keyboard.press('Backspace');
		await expect(items).toHaveText(['One']);
		await expect(line).toHaveText('Two');
		await page.keyboard.press('Backspace');
		await expect(items).toHaveText(['OneTwo']);
		await expect(line).toHaveCount(0);

		// A nested item moves out one level at a time.
		await page.keyboard.press('End');
		await page.keyboard.press('Enter');
		await page.keyboard.press('Tab');
		await expect(body.locator('li li')).toHaveCount(1);
		await page.keyboard.press('Backspace');
		await expect(body.locator('li li')).toHaveCount(0);
		await expect(items).toHaveCount(2);
		await page.keyboard.press('Backspace');
		await expect(items).toHaveText(['OneTwo']);
		await expect(line).toHaveCount(1);
	} finally {
		await page.goto('about:blank');
		await rm(path, { force: true });
	}
});

test('moves lines with Alt and the arrow keys', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await page.goto('/');
		await createManuscript(page, path);
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		await body.click();
		await page.keyboard.type('One');
		for (const text of ['Two', 'Three']) {
			await page.keyboard.press('Enter');
			await page.keyboard.type(text);
		}
		const lines = body.locator(':scope > p');
		await page.keyboard.press('Alt+ArrowUp');
		await expect(lines).toHaveText(['One', 'Three', 'Two']);
		// The cursor stays where it was in the line.
		await page.keyboard.type('!');
		await page.keyboard.press('Shift+ArrowUp');
		await page.keyboard.press('Alt+ArrowDown');
		await expect(lines).toHaveText(['Two', 'One', 'Three!']);
		await page.keyboard.press('Control+z');
		await expect(lines).toHaveText(['One', 'Three!', 'Two']);
	} finally {
		await page.goto('about:blank');
		await rm(path, { force: true });
	}
});

test('starts a line after the last block with Tab or the arrow keys', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	const paragraph = (text: string) => ({
		type: 'paragraph',
		content: [{ type: 'text', text }]
	});
	const cell = {
		type: 'tableCell',
		attrs: { colspan: 1, rowspan: 1, colwidth: null },
		content: [paragraph('Cell')]
	};
	const open = async (...content: object[]) => {
		await writeFile(
			path,
			JSON.stringify({
				schemaVersion: 10,
				metadata: {
					authors: ['Ada', 'Grace'].map((text) => [{ type: 'text', text }]),
					language: 'en'
				},
				publication: { template: 'preprint', options: { fontSize: 10 } },
				content: { type: 'doc', content }
			})
		);
		await page.goto('/');
		await page.locator('aside').getByRole('button', { name: path }).click();
		await expect(page.getByLabel('Manuscript body')).toBeEditable();
	};
	const close = async () => {
		await expect(page.getByRole('status')).toHaveText('Saved');
		await page.getByLabel('Close ' + path).click();
		await expect(page.getByLabel('Manuscript body')).toHaveCount(0);
	};
	const body = page.getByLabel('Manuscript body');
	const authors = page.getByRole('textbox', { name: 'Authors', exact: true });
	try {
		for (const key of ['Tab', 'ArrowRight', 'ArrowDown']) {
			await open({ type: 'authors' });
			await authors.click();
			await authors.press('Control+Home');
			if (key !== 'Tab') {
				// The arrow keys still move between the names.
				await authors.press(key);
				await expect(authors).toBeFocused();
				await authors.press('Control+End');
			}
			await authors.press(key);
			await page.keyboard.type('Below');
			await expect(body.locator('[data-kind="authors"] + p')).toHaveText('Below');
			await expect(authors.locator('div')).toHaveText(['Ada', 'Grace']);
			// The next time, the cursor moves to the line that is there.
			await authors.press('Control+End');
			await authors.press(key);
			await page.keyboard.type('Now ');
			await expect(body.locator(':scope > p')).toHaveText(['Now Below']);
			await close();
		}
		for (const key of ['Tab', 'ArrowRight', 'ArrowDown']) {
			await open({ type: 'equation', attrs: { id: 'sum', source: 'x' } });
			await body.locator('[data-kind="equation"]').click();
			await page.keyboard.press(key);
			await page.keyboard.type('Below');
			await expect(body.locator('[data-kind="equation"] + p')).toHaveText('Below');
			await close();
		}
		await open({
			type: 'table',
			attrs: { id: 'table', caption: [] },
			content: [
				{ type: 'tableRow', content: [cell, cell] },
				{ type: 'tableRow', content: [cell, cell] }
			]
		});
		await body.locator('td').first().click();
		await page.keyboard.press('ArrowDown');
		await expect(body.locator(':scope > p')).toHaveCount(0);
		await page.keyboard.press('ArrowDown');
		await page.keyboard.type('Below');
		await expect(body.locator(':scope > p')).toHaveText(['Below']);
		await expect(body.locator('td')).toHaveText(['Cell', 'Cell', 'Cell', 'Cell']);
		await close();
	} finally {
		await rm(path, { force: true });
	}
});

test('shows working keyboard shortcuts in the toolbar tooltips', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await page.goto('/');
		await createManuscript(page, path);
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		await body.click();
		await page.keyboard.type('Word');
		for (const [name, keys, selector] of [
			['Bulleted list', 'Ctrl+Shift+8', 'ul'],
			['Numbered list', 'Ctrl+Shift+7', 'ol'],
			['Block quote', 'Ctrl+Shift+9', 'blockquote'],
			['Bold', 'Ctrl+B', 'strong'],
			['Italic', 'Ctrl+I', 'em'],
			['Superscript', 'Ctrl+.', 'sup'],
			['Subscript', 'Ctrl+,', 'sub']
		]) {
			await page.getByRole('button', { name, exact: true }).hover();
			await expect(page.locator('.tooltip:visible')).toHaveText(name + ' ' + keys);
			const press = keys
				.replace('Ctrl', 'Control')
				.replace(/Shift\+(\d)$/, 'Shift+Digit$1')
				.replace(/[A-Z]$/, (letter) => letter.toLowerCase());
			await body.press('Home');
			await page.keyboard.press('Shift+End');
			await page.keyboard.press(press);
			await expect(body.locator(selector)).toHaveText('Word');
			await page.keyboard.press(press);
			await expect(body.locator(selector)).toHaveCount(0);
		}
	} finally {
		await rm(path, { force: true });
	}
});

test('keeps the toolbar in one row and shows where it continues', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await page.goto('/');
		await createManuscript(page, path);
		await expect(page.getByLabel('Manuscript body')).toBeEditable();
		const tools = page.getByRole('toolbar', { name: 'Editing tools' });
		const [left, right] = [tools.locator('.more.left'), tools.locator('.more.right')];
		await expect(right).toHaveCount(0);
		await page.setViewportSize({ width: 390, height: 740 });
		await expect(right).toBeVisible();
		await expect(left).toHaveCount(0);
		expect((await tools.boundingBox())!.height).toBeLessThan(50);
		const tool = (name: string) => tools.getByRole('button', { name, exact: true });
		await expect(tool('Switch to preview')).toBeInViewport({ ratio: 1 });
		await expect(tool('Find')).not.toBeInViewport();
		await tool('Bold').hover();
		await expect(page.locator('.tooltip:visible')).toHaveText('Bold Ctrl+B');

		await right.click();
		await expect(left).toBeVisible();
		await tool('Undo').hover();
		await page.mouse.wheel(0, 1000);
		await expect(right).toHaveCount(0);
		await tool('Find').click();
		await expect(page.getByLabel('Find text')).toBeVisible();
	} finally {
		await rm(path, { force: true });
	}
});

test('adds, changes and removes links, and keeps pasted ones', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	const saved = () => readFile(path, 'utf8');
	try {
		await page.goto('/');
		await createManuscript(page, path);
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		await body.click();
		await page.keyboard.type('Read this');
		for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowLeft');
		const links = body.locator('a');
		const address = page.getByLabel('Link address');
		await page.keyboard.press('Control+k');
		await expect(address).toBeFocused();
		await page.keyboard.type('not an address');
		await page.keyboard.press('Enter');
		const card = page.getByRole('group', { name: 'Link', exact: true });
		await expect(card.getByRole('status')).toHaveText('Enter a web address or an email address.');
		await address.fill('example.com/paper');
		await page.keyboard.press('Enter');
		await expect(links).toHaveText('this');
		await expect(links).toHaveAttribute('href', 'https://example.com/paper');
		await expect(body).toBeFocused();
		await expect.poll(saved).toContain('"href": "https://example.com/paper"');

		// Text typed after a link is not part of it.
		await page.keyboard.press('ArrowRight');
		await expect(card).toHaveCount(0);
		await page.keyboard.type(' now ');
		await expect(links).toHaveText('this');
		await page.getByRole('button', { name: 'Link', exact: true }).click();
		await address.fill('ada@example.com');
		await address.press('Enter');
		await expect(links.last()).toHaveAttribute('href', 'mailto:ada@example.com');
		await expect(body).toHaveText('Read this now ada@example.com');

		await links.first().click();
		await expect(address).toHaveValue('https://example.com/paper');
		await expect(card.getByRole('link', { name: 'Open' })).toHaveAttribute(
			'href',
			'https://example.com/paper'
		);
		await address.fill('https://other.org');
		await address.press('Enter');
		await expect(links.first()).toHaveAttribute('href', 'https://other.org');
		await card.getByRole('button', { name: 'Remove link' }).click();
		await expect(links).toHaveText(['ada@example.com']);
		await page.keyboard.press('Control+z');
		await expect(links).toHaveText(['this', 'ada@example.com']);

		// Escape leaves the text as it was.
		await page.keyboard.press('Control+a');
		await page.keyboard.press('Control+k');
		await address.fill('https://unwanted.org');
		await address.press('Escape');
		await expect(card).toHaveCount(0);
		await expect(links).toHaveCount(2);

		await page.keyboard.press('ArrowRight');
		await body.evaluate((element) => {
			const data = new DataTransfer();
			data.setData(
				'text/html',
				'<p> <a href="https://pasted.org/">pasted</a> <a href="#note">note</a></p>'
			);
			const paste = { clipboardData: data, bubbles: true, cancelable: true };
			element.dispatchEvent(new ClipboardEvent('paste', paste));
		});
		await expect(links).toHaveText(['this', 'ada@example.com', 'pasted']);
		await expect(body).toContainText('note');
		await expect.poll(saved).toContain('https://pasted.org/');
		await page.getByRole('button', { name: 'Switch to preview' }).click();
		await expect(page.getByTitle('PDF preview')).toBeVisible();
	} finally {
		await rm(path, { force: true });
	}
});

test('links text in captions, footnotes and author names', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	const saved = () => readFile(path, 'utf8');
	try {
		await page.goto('/');
		await createManuscript(page, path);
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		await body.click();
		await page.keyboard.type('Words');
		await page.getByRole('button', { name: 'Insert table', exact: true }).click();
		const address = page.getByLabel('Link address');
		const caption = body.getByLabel('Table caption');
		await caption.click();
		await page.keyboard.type('Data from here');
		for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowLeft');
		await page.keyboard.press('Control+k');
		await expect(address).toBeFocused();
		await page.keyboard.type('data.org');
		await page.keyboard.press('Enter');
		await expect(caption).toBeFocused();
		await expect(caption.locator('a')).toHaveText('here');
		await expect(caption.locator('a')).toHaveAttribute('href', 'https://data.org');
		await expect.poll(saved).toContain('"https://data.org"');
		// The card belongs to the field, so it goes when the field loses the focus.
		await expect(address).toHaveCount(1);
		await body.getByText('Words', { exact: true }).click();
		await expect(address).toHaveCount(0);

		// The toolbar links in the field that was used last.
		await page.getByRole('tab', { name: 'Elements' }).click();
		await page.getByRole('button', { name: 'Authors', exact: true }).click();
		const authors = page.getByRole('textbox', { name: 'Authors', exact: true });
		await authors.click();
		await page.keyboard.type('Ada');
		await page.keyboard.press('Enter');
		await page.keyboard.type('Grace');
		await page.keyboard.press('Shift+Home');
		await page.getByRole('button', { name: 'Link', exact: true }).click();
		await expect(address).toBeFocused();
		await page.keyboard.type('grace@navy.mil');
		await page.keyboard.press('Enter');
		await expect(authors.locator('div')).toHaveText(['Ada', 'Grace']);
		await expect(authors.locator('a')).toHaveAttribute('href', 'mailto:grace@navy.mil');
		await page.keyboard.press('Control+z');
		await expect(authors.locator('a')).toHaveCount(0);
		await page.keyboard.press('Control+Shift+z');
		await expect(authors.locator('a')).toHaveText('Grace');

		await body.getByText('Words', { exact: true }).click();
		await page.keyboard.press('End');
		await page.getByRole('button', { name: 'Insert footnote', exact: true }).click();
		const note = page.getByLabel('Footnote text');
		await expect(note).toBeFocused();
		await page.keyboard.type('See ');
		await page.keyboard.press('Control+k');
		await address.fill('https://notes.org');
		await address.press('Enter');
		await expect(note).toHaveText('See https://notes.org');
		await page.keyboard.press('Enter');
		await expect(body).toBeFocused();
		await page.keyboard.type(' continues');
		const mark = body.locator('[data-kind="footnote"]');
		await expect(mark).toHaveText('See https://notes.org');
		await expect(body.locator('p', { hasText: 'continues' })).toHaveCount(1);
		// A footnote can be changed later.
		await mark.click();
		await expect(note.locator('a')).toHaveCount(1);
		await note.press('Home');
		await page.keyboard.type('Also: ');
		await expect.poll(saved).toContain('"Also: See "');

		await page.reload();
		await expect(caption.locator('a')).toHaveText('here');
		await expect(authors.locator('a')).toHaveText('Grace');
		await expect(mark).toHaveText('Also: See https://notes.org');
		await page.getByRole('button', { name: 'Switch to preview' }).click();
		await expect(page.getByTitle('PDF preview')).toBeVisible();
	} finally {
		await rm(path, { force: true });
	}
});

test('opens footnotes below their number, or shows them in the margin', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	const text = (value: string) => ({ type: 'text', text: value });
	const footnote = (note: string) => ({ type: 'footnote', attrs: { note: [text(note)] } });
	const long = 'A long first note that takes several lines in the margin. '.repeat(4).trim();
	await writeFile(
		path,
		JSON.stringify({
			schemaVersion: 10,
			metadata: { authors: [], language: 'en' },
			publication: { template: 'default', options: {} },
			content: {
				type: 'doc',
				content: [
					{
						type: 'paragraph',
						content: [text('One'), footnote(long), text(' two'), footnote('Second'), text(' end')]
					}
				]
			}
		})
	);
	try {
		await page.setViewportSize({ width: 1500, height: 800 });
		await page.goto('/?open=' + path);
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		const marks = body.locator('[data-kind="footnote"]');
		const notes = body.locator('.margin-note');
		const card = page.getByRole('group', { name: 'Footnote', exact: true });
		const field = card.getByLabel('Footnote text');
		const numbers = () =>
			marks.evaluateAll((all) => all.map((mark) => getComputedStyle(mark, '::before').content));
		expect(await numbers()).toEqual(['"1"', '"2"']);
		await expect(notes.first()).toBeHidden();
		await marks.nth(1).click();
		await expect(field).toHaveText('Second');
		const mark = (await marks.nth(1).boundingBox())!;
		await expect.poll(async () => Math.abs((await card.boundingBox())!.x - mark.x)).toBeLessThan(5);
		expect((await card.boundingBox())!.y).toBeGreaterThan(mark.y);

		await page.getByRole('tab', { name: 'Document' }).click();
		const toggle = page.getByRole('checkbox', { name: 'Show footnotes in the margin' });
		await expect(toggle).not.toBeChecked();
		await toggle.check();
		await body.click({ position: { x: 5, y: 300 } });
		await expect(card).toHaveCount(0);
		const box = async (index: number) => (await notes.nth(index).boundingBox())!;
		await expect
			.poll(async () => (await box(1)).y - (await box(0)).y - (await box(0)).height)
			.toBeGreaterThan(0);
		const column = (await body.boundingBox())!;
		expect((await box(0)).x).toBeGreaterThan(column.x + column.width);
		const line = (await marks.first().boundingBox())!;
		expect(Math.abs((await box(0)).y - line.y)).toBeLessThan(20);

		// The card opens in the place of the note, also after typing in it.
		await notes.nth(1).click();
		await field.click();
		await page.keyboard.press('End');
		await page.keyboard.type(' note');
		await expect(notes.nth(1)).toHaveText('Second note');
		await expect
			.poll(async () => Math.abs((await card.boundingBox())!.y - (await box(1)).y))
			.toBeLessThan(2);
		await expect.poll(() => readFile(path, 'utf8')).toContain('"Second note"');

		await page.reload();
		await expect(toggle).toBeChecked();
		await expect(notes.nth(1)).toBeVisible();
		// A narrow page has no margin.
		await page.setViewportSize({ width: 500, height: 800 });
		await expect(notes.nth(1)).toBeHidden();
	} finally {
		await rm(path, { force: true });
	}
});

test('changes the text of a link, and gives a new link its text', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await page.goto('/');
		await createManuscript(page, path);
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		await body.click();
		await page.keyboard.type('See ');
		const links = body.locator('a');
		const text = page.getByLabel('Link text');
		const address = page.getByLabel('Link address');
		await page.keyboard.press('Control+k');
		await expect(address).toBeFocused();
		await page.keyboard.type('example.com');
		await page.keyboard.press('Shift+Tab');
		await expect(text).toBeFocused();
		await page.keyboard.type('the page');
		await page.keyboard.press('Enter');
		await expect(body).toBeFocused();
		await expect(links).toHaveText('the page');
		await expect(links).toHaveAttribute('href', 'https://example.com');
		await page.keyboard.type(' now');
		await expect(body).toHaveText('See the page now');

		await links.click();
		await expect(text).toHaveValue('the page');
		await text.fill('this new page');
		// Both fields can be changed in one go.
		await page.keyboard.press('Tab');
		await expect(address).toBeFocused();
		await expect(links).toHaveText('this new page');
		await address.fill('https://other.org');
		await page.keyboard.press('Enter');
		await expect(links).toHaveAttribute('href', 'https://other.org');
		await expect(body).toHaveText('See this new page now');
		await expect.poll(() => readFile(path, 'utf8')).toContain('"text": "this new page"');

		// Leaving the card stores a new link too.
		await page.keyboard.press('Control+End');
		await page.keyboard.press('Control+k');
		await address.fill('left.org');
		await body.click();
		await expect(links).toHaveText(['this new page', 'https://left.org']);
	} finally {
		await rm(path, { force: true });
	}
});

test('marks citations, equations and figures inside selected text', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	const words = (text: string) => ({ type: 'text', text });
	const citation = { type: 'citation', attrs: { key: 'key', form: 'prose', supplement: '' } };
	const equation = { type: 'inlineEquation', attrs: { source: 'x^2' } };
	const panels = [{ src: 'docs/typstdocs-preview.png', width: 40, breakBefore: false }];
	const manuscript = {
		schemaVersion: 10,
		metadata: { authors: [], language: 'en' },
		publication: { template: 'preprint', options: { fontSize: 12 } },
		content: {
			type: 'doc',
			content: [
				{
					type: 'paragraph',
					content: [words('One '), citation, words(' two '), equation, words(' three')]
				},
				{ type: 'figure', attrs: { id: 'f', caption: [words('Caption')], panels } },
				{ type: 'paragraph', content: [words('End')] }
			]
		}
	};
	try {
		await writeFile(path, JSON.stringify(manuscript));
		await page.goto('/?open=' + path);
		const body = page.getByLabel('Manuscript body');
		const marked = body.locator('.in-selection');
		const kinds = () =>
			marked.evaluateAll((items: HTMLElement[]) => items.map((item) => item.dataset.kind));
		await expect(body.getByAltText('x^2')).toBeVisible();
		const line = (await body.locator('p').first().boundingBox())!;
		const item = (await body.locator('[data-kind="citation"]').boundingBox())!;
		const figure = (await body.locator('figure').boundingBox())!;
		const last = (await body.getByText('End').boundingBox())!;
		const y = line.y + line.height / 2;
		await page.mouse.move(line.x + 2, y);
		await page.mouse.down();
		await page.mouse.move(item.x + item.width + 8, y, { steps: 5 });
		await expect.poll(kinds).toEqual(['citation']);
		await page.mouse.move(figure.x + 200, last.y + last.height / 2, { steps: 10 });
		await expect.poll(kinds).toEqual(['citation', 'inlineEquation', 'figure']);
		await page.mouse.up();
		// The marks only show the selection, which still covers the text.
		expect(await page.evaluate(() => getSelection()?.toString())).toContain('three');
		await page.keyboard.press('ArrowLeft');
		await expect(marked).toHaveCount(0);
		await page.keyboard.press('Control+a');
		await expect.poll(kinds).toEqual(['citation', 'inlineEquation', 'figure']);
		// A selected element has its own outline.
		await body.locator('[data-kind="citation"]').click();
		await expect(marked).toHaveCount(0);
	} finally {
		await rm(path, { force: true });
	}
});

test('encloses selected text in brackets, also in captions and equations', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await page.goto('/');
		await createManuscript(page, path);
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		await body.click();
		await page.keyboard.type('one two');
		for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowLeft');
		// The text stays selected for another pair.
		await page.keyboard.type('([');
		const line = body.locator('p').first();
		await expect(line).toHaveText('one ([two])');
		await page.keyboard.press('Control+z');
		await expect(line).toHaveText('one (two)');
		await page.keyboard.press('Control+z');
		await expect(line).toHaveText('one two');
		// Keyboards on a screen enter text without pressing a key.
		await page.keyboard.insertText('{');
		await expect(line).toHaveText('one {two}');
		await page.keyboard.press('ArrowRight');
		await page.keyboard.type('(');
		await expect(line).toHaveText('one {two(}');

		await page.keyboard.press('End');
		await page.getByRole('button', { name: 'Inline math', exact: true }).click();
		const math = page.getByLabel('Typst math');
		await math.fill('a + b');
		await math.press('Shift+Home');
		await math.press('(');
		await expect(math).toHaveValue('(a + b)');
		await math.press('End');
		await math.pressSequentially('/2');
		await expect(math).toHaveValue('(a + b)/2');
		await expect.poll(() => readFile(path, 'utf8')).toContain('"source": "(a + b)/2"');
		await math.press('Enter');
		await expect(math).toHaveValue('(a + b)/2\n');
		await math.press('Escape');
		await expect(body).toBeFocused();

		await page.getByRole('button', { name: 'Insert table', exact: true }).click();
		const caption = body.getByLabel('Table caption');
		await caption.click();
		await page.keyboard.type('Data');
		await page.keyboard.press('Shift+Home');
		await page.keyboard.type('(');
		await expect(caption).toHaveText('(Data)');
	} finally {
		await rm(path, { force: true });
	}
});

for (const split of ['Enter', 'an element'])
	test('keeps one abstract when ' + split + ' splits it', async ({ page }) => {
		const path = 'test-' + randomUUID() + '.typdoc';
		try {
			await page.goto('/');
			await createManuscript(page, path);
			const body = page.getByLabel('Manuscript body');
			await body.click();
			await page.getByRole('tab', { name: 'Elements' }).click();
			await page.getByRole('button', { name: 'Abstract', exact: true }).click();
			await page.keyboard.type('one two');
			for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft');
			if (split === 'Enter') await page.keyboard.press('Enter');
			else {
				await page.getByRole('button', { name: 'Equation', exact: true }).click();
				await expect(body.locator('[data-kind="equation"]')).toHaveCount(1);
			}
			await expect(body.locator('[data-kind="abstract"]')).toHaveText(['one ']);
			await expect(body.locator('p').first()).toHaveText('two');
			await page.keyboard.press('Control+s');
			await expect(page.getByRole('status').first()).toHaveText('Saved');
			await expect.poll(() => readFile(path, 'utf8')).toContain('"text": "two"');
		} finally {
			await rm(path, { force: true });
		}
	});

test('inserts elements after selected text or a selected figure', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await page.goto('/');
		await createManuscript(page, path);
		const body = page.getByLabel('Manuscript body');
		await body.click();
		await page.keyboard.type('one two');
		await page.keyboard.press('Control+Shift+ArrowLeft');
		await page.getByRole('button', { name: 'Footnote', exact: true }).click();
		await expect(body.locator('p').first().locator('[data-kind="footnote"]')).toHaveCount(1);
		await expect(body.locator('p').first()).toContainText('one two');
		await page.getByRole('tab', { name: 'Elements' }).click();
		await page.getByRole('button', { name: 'Figure', exact: true }).click();
		const figure = body.locator('[data-kind="figure"]');
		await expect(figure).toHaveClass(/ProseMirror-selectednode/);
		await page.getByRole('button', { name: 'Insert table', exact: true }).click();
		await expect(body.locator('table')).toHaveCount(1);
		await expect(figure).toHaveCount(1);
	} finally {
		await rm(path, { force: true });
	}
});

test('replaces a selection from a heading into a list with Enter', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await page.goto('/');
		await createManuscript(page, path);
		const body = page.getByLabel('Manuscript body');
		await body.click();
		await page.keyboard.type('Heading');
		await page.getByLabel('Block style').selectOption('1');
		await page.keyboard.press('Enter');
		await page.keyboard.type('item');
		await page.keyboard.press('Control+Shift+8');
		await expect(body.locator('li')).toHaveText('item');
		await page.keyboard.press('ArrowLeft');
		await page.keyboard.press('ArrowLeft');
		await page.keyboard.press('Shift+ArrowUp');
		await page.keyboard.press('Shift+Home');
		await page.keyboard.press('Enter');
		await expect(body).not.toContainText('Heading');
		await expect(body).toContainText('em');
		await page.keyboard.press('Control+z');
		await expect(body).toContainText('Heading');
	} finally {
		await rm(path, { force: true });
	}
});
