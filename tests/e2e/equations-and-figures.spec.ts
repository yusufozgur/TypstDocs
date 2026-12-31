import { expect, test } from './test.js';
import { randomUUID } from 'node:crypto';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { createManuscript } from './manuscript.js';

test('keeps the scroll position when the first click is on an equation', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	const paragraphs = Array.from({ length: 80 }, (_, i) => ({
		type: 'paragraph',
		content: [{ type: 'text', text: 'Paragraph ' + i }]
	}));
	const manuscript = {
		schemaVersion: 10,
		metadata: { authors: [], language: 'en' },
		publication: { template: 'preprint', options: { fontSize: 10 } },
		content: {
			type: 'doc',
			content: [
				...paragraphs,
				{ type: 'equation', attrs: { id: 'sum', source: 'x + y' } },
				...paragraphs
			]
		}
	};
	try {
		await writeFile(path, JSON.stringify(manuscript));
		await page.goto('/');
		await page.locator('aside').getByRole('button', { name: path }).click();
		const equation = page.getByLabel('Manuscript body').locator('[data-kind="equation"]');
		await expect(page.getByAltText('x + y')).toBeVisible();
		await equation.evaluate((element) => element.scrollIntoView({ block: 'center' }));
		const before = (await equation.boundingBox())!;
		// The browser scrolls while the button is down, which an instant click skips.
		await equation.click({ delay: 100 });
		await expect(page.getByLabel('Typst math')).toBeVisible();
		expect(Math.abs((await equation.boundingBox())!.y - before.y)).toBeLessThan(2);
	} finally {
		await rm(path, { force: true });
	}
});

test('suggests an equation for text between dollar signs', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await page.goto('/');
		await createManuscript(page, path);
		const body = page.getByLabel('Manuscript body');
		const inline = page.getByRole('button', { name: 'Inline equation', exact: true });
		const block = page.getByRole('button', { name: 'Block equation', exact: true });
		const lines = body.locator('p');
		await body.click();
		// Amounts of money and unfinished equations are only text.
		await page.keyboard.type('It costs $5 and $');
		await expect(inline).toHaveCount(0);
		await page.keyboard.type('6, so $x^2$');
		await expect(inline).toBeVisible();
		await expect(body).toBeFocused();
		await page.keyboard.press('Tab');
		await expect(inline).toHaveCount(0);
		await expect(body).toBeFocused();
		await page.keyboard.type(' holds');
		// An invisible character for the cursor follows the equation.
		await expect(lines).toHaveText(['It costs $5 and $6, so \u2060 holds']);
		await expect(lines.getByAltText('x^2')).toBeVisible();
		const saved = () => readFile(path, 'utf8');
		await expect.poll(saved).toContain('"source": "x^2"');

		// Enter starts a new line, and Escape hides the suggestion. Both keep the text.
		await page.keyboard.press('Enter');
		await page.keyboard.type('$a$');
		await expect(inline).toBeVisible();
		await page.keyboard.press('Enter');
		await expect(inline).toHaveCount(0);
		await expect(lines).toHaveCount(3);
		await expect(lines.nth(1)).toHaveText('$a$');
		await page.keyboard.type('$c$');
		await expect(inline).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(inline).toHaveCount(0);
		await expect(lines.nth(2)).toHaveText('$c$');
		// The suggestion returns with the cursor, also inside the dollar signs.
		await page.keyboard.press('ArrowUp');
		await expect(inline).toBeVisible();
		await page.keyboard.press('ArrowDown');
		await page.keyboard.press('End');
		await expect(inline).toBeVisible();
		await page.keyboard.press('ArrowLeft');
		await page.keyboard.press('ArrowLeft');
		await expect(inline).toBeVisible();
		await page.keyboard.press('End');
		for (let i = 0; i < 3; i++) await page.keyboard.press('Backspace');

		await page.keyboard.type('Then $$y^2$');
		await expect(inline).toHaveCount(0);
		await page.keyboard.type('$');
		await block.click();
		await expect(body.locator('[data-kind="equation"]').getByAltText('y^2')).toBeVisible();
		await expect(body).toBeFocused();
		await page.keyboard.type('follows');
		await expect(lines.nth(2)).toHaveText('Then');
		await expect(lines.nth(3)).toHaveText('follows');
		// Undo brings the dollar signs back, without another suggestion.
		await page.keyboard.press('Control+z');
		await page.keyboard.press('Control+z');
		await expect(lines.nth(2)).toHaveText('Then $$y^2$$');
		await expect(block).toHaveCount(0);

		// Code keeps its dollar signs.
		await page.getByRole('button', { name: 'Code block', exact: true }).click();
		// The text takes the focus in the next frame. Until then, a space presses the button again.
		await expect(body).toBeFocused();
		await page.keyboard.type(' $b$');
		await expect(body.locator('pre')).toContainText('$b$');
		await expect(inline).toHaveCount(0);
	} finally {
		await rm(path, { force: true });
	}
});

test('copies text with an equation to another manuscript and to plain text', async ({
	page,
	context
}) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	const base = 'test-' + randomUUID();
	const [from, to] = [base + '-a.typdoc', base + '-b.typdoc'];
	const manuscript = (...content: object[]) =>
		JSON.stringify({
			schemaVersion: 10,
			metadata: { authors: [], language: 'en' },
			publication: { template: 'preprint', options: { fontSize: 12 } },
			content: { type: 'doc', content }
		});
	const words = (text: string) => ({ type: 'text', text });
	const equation = { type: 'inlineEquation', attrs: { source: 'x^2' } };
	const block = { type: 'equation', attrs: { id: 'e', source: 'y = 1' } };
	const citation = { type: 'citation', attrs: { key: 'ada', form: 'prose', supplement: '' } };
	const reference = { type: 'crossReference', attrs: { target: 'e' } };
	const sentence = {
		type: 'paragraph',
		content: [words('so '), equation, words(' holds by '), citation, words(' and '), reference]
	};
	try {
		await writeFile(from, manuscript(sentence, block, { type: 'paragraph' }));
		await writeFile(to, manuscript({ type: 'paragraph', content: [words('Here: ')] }));
		await page.goto('/?open=' + from);
		const body = page.getByLabel('Manuscript body');
		await expect(body.getByAltText('x^2')).toBeVisible();
		await body.getByText('holds').click();
		await page.keyboard.press('Control+a');
		await page.keyboard.press('Control+c');
		// The text of the copy, and what a program that takes formatted text shows.
		const read = (type: string) =>
			page.evaluate(async (type) => {
				const [item] = await navigator.clipboard.read();
				return (await item.getType(type)).text();
			}, type);
		expect((await read('text/plain')).trim()).toBe(
			'so $x^2$ holds by @ada and Equation 1\n\n$ y = 1 $'
		);
		const shown = await page.evaluate(
			(html) => new DOMParser().parseFromString(html, 'text/html').body.textContent,
			await read('text/html')
		);
		expect(shown).toContain('so $x^2$ holds by @ada and Equation 1');
		// Part of a line joins the line it is pasted into.
		// Just after a click, ProseMirror puts the cursor back when a key moves it.
		await body.getByText('holds').click();
		await expect(async () => {
			await page.keyboard.press('Home');
			await page.keyboard.press('Shift+End');
			await page.keyboard.press('Control+c');
			expect(await read('text/plain')).toBe('so $x^2$ holds by @ada and Equation 1');
		}).toPass({ timeout: 5000 });

		await page.goto('/?open=' + to);
		await body.getByText('Here:').click();
		await page.keyboard.press('End');
		await page.keyboard.press('Control+v');
		await expect(body.getByAltText('x^2')).toBeVisible();
		await expect(body.locator('p').first()).toHaveText(/^Here: so \u2060 holds by @ada/);
		await expect(body.locator('[data-kind="citation"]')).toHaveAttribute('data-value', 'ada');
		await expect.poll(() => readFile(to, 'utf8')).toContain('"source": "x^2"');
		expect(await readFile(to, 'utf8')).not.toContain('$');
	} finally {
		for (const path of [from, to]) await rm(path, { force: true });
	}
});

test('turns selected text into an equation with dollar signs', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await page.goto('/');
		await createManuscript(page, path);
		const body = page.getByLabel('Manuscript body');
		const inline = page.getByRole('button', { name: 'Inline equation', exact: true });
		const block = page.getByRole('button', { name: 'Block equation', exact: true });
		const line = body.locator('p').first();
		await body.click();
		await page.keyboard.type('so x^2');
		for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowLeft');
		await page.keyboard.type('$');
		await expect(line).toHaveText('so $x^2$');
		await expect(inline).toBeVisible();
		// The text stays selected, so another dollar sign makes a block equation.
		await page.keyboard.type('$');
		await expect(line).toHaveText('so $$x^2$$');
		await expect(block).toBeVisible();
		await page.keyboard.press('Control+z');
		await expect(line).toHaveText('so $x^2$');
		await expect(block).toHaveCount(0);
		await page.keyboard.press('Control+z');
		await expect(line).toHaveText('so x^2');
		await page.keyboard.type('$');
		await expect(inline).toBeVisible();
		await page.keyboard.press('Tab');
		await expect(inline).toHaveCount(0);
		await expect(line.getByAltText('x^2')).toBeVisible();
		await page.keyboard.type(' holds');
		await expect(line).toHaveText('so \u2060 holds');
		await expect.poll(() => readFile(path, 'utf8')).toContain('"source": "x^2"');
	} finally {
		await rm(path, { force: true });
	}
});

test('keeps the page in place when a suggested equation is accepted', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	const paragraphs = Array.from({ length: 80 }, (_, i) => ({
		type: 'paragraph',
		content: [{ type: 'text', text: 'Paragraph ' + i }]
	}));
	const manuscript = {
		schemaVersion: 10,
		metadata: { authors: [], language: 'en' },
		publication: { template: 'preprint', options: { fontSize: 10 } },
		content: { type: 'doc', content: paragraphs }
	};
	try {
		await writeFile(path, JSON.stringify(manuscript));
		await page.goto('/');
		await page.locator('aside').getByRole('button', { name: path }).click();
		const body = page.getByLabel('Manuscript body');
		const line = body.getByText('Paragraph 40');
		const scrolled = () => page.locator('article').evaluate((article) => article.scrollTop);
		for (const [typed, source, place, click] of [
			[' $a$', 'a', 'center', false],
			[' $b$', 'b', 'center', true],
			// The new line below the block may be outside the window.
			[' $$c$$', 'c', 'end', false],
			[' $$d$$', 'd', 'center', true]
		] as const) {
			await line.evaluate((element, block) => element.scrollIntoView({ block }), place);
			await line.click();
			await page.keyboard.press('End');
			await page.keyboard.type(typed);
			const suggestion = page.getByRole('button', { name: /^(Inline|Block) equation$/ });
			await expect(suggestion).toBeVisible();
			const before = await scrolled();
			expect(before).toBeGreaterThan(0);
			const top = (await line.boundingBox())!.y;
			if (click) await suggestion.click();
			else await page.keyboard.press('Tab');
			await expect(body.getByAltText(source, { exact: true })).toBeVisible();
			expect(Math.abs((await scrolled()) - before)).toBeLessThan(2);
			expect(Math.abs((await line.boundingBox())!.y - top)).toBeLessThan(3);
		}
	} finally {
		await rm(path, { force: true });
	}
});

test('keeps the cursor out of inline items, and deletes them or opens equations', async ({
	page
}) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	const items = [
		{ type: 'citation', attrs: { key: 'key', form: 'parenthetical', supplement: '' } },
		{ type: 'inlineEquation', attrs: { source: 'x' } }
	];
	const manuscript = {
		schemaVersion: 10,
		metadata: { authors: [], language: 'en' },
		publication: { template: 'preprint', options: { fontSize: 12 } },
		content: {
			type: 'doc',
			content: items.map((item) => ({
				type: 'paragraph',
				content: [{ type: 'text', text: 'See ' }, item]
			}))
		}
	};
	try {
		await writeFile(path, JSON.stringify(manuscript));
		await page.goto('/');
		await page.locator('aside').getByRole('button', { name: path }).click();
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		for (const [i, { type }] of items.entries()) {
			const line = body.locator('p').nth(i);
			const item = line.locator('[data-kind="' + type + '"]');
			// The box fits into the line of text.
			expect((await item.boundingBox())!.height).toBeLessThan(26);
			await item.click();
			await page.keyboard.press('ArrowRight');
			await page.keyboard.type('ab');
			await expect(line).toHaveText(/^See .*\u2060ab$/);
			await page.keyboard.press('ArrowLeft');
			await page.keyboard.press('ArrowLeft');
			await page.keyboard.press('Backspace');
			await expect(item).toHaveCount(0);
			// An equation loses its last dollar sign first.
			await expect(line).toHaveText(type === 'citation' ? 'See ab' : 'See $xab');
		}
		// Typing the dollar sign again brings the equation back.
		const line = body.locator('p').nth(1);
		const equation = line.locator('[data-kind="inlineEquation"]');
		await page.keyboard.type('$');
		await page.keyboard.press('Tab');
		await expect(equation).toHaveCount(1);
		// The first press selects the equation.
		await page.keyboard.press('ArrowLeft');
		await page.keyboard.press('ArrowLeft');
		await page.keyboard.press('Delete');
		await expect(line).toHaveText('See x$ab');
		await page.keyboard.press('Control+z');
		await expect(equation).toHaveCount(1);
		// A selected equation is deleted whole.
		await equation.click();
		await page.keyboard.press('Escape');
		await expect(body).toBeFocused();
		await page.keyboard.press('Backspace');
		await expect(line).toHaveText('See ab');
	} finally {
		await rm(path, { force: true });
	}
});

test('shows the cursor beside an inline equation', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await page.goto('/');
		await createManuscript(page, path);
		const body = page.getByLabel('Manuscript body');
		await body.click();
		await page.keyboard.type('So ');
		await page.getByRole('button', { name: 'Inline math', exact: true }).click();
		await page.getByLabel('Typst math').fill('x/y');
		await expect(page.getByAltText('x/y')).toBeVisible();
		await page.getByLabel('Typst math').press('Escape');
		await page.keyboard.press('ArrowLeft');
		await expect(page.getByLabel('Typst math')).toHaveCount(0);
		const line = body.locator('p').first();
		await expect(line.locator('.ProseMirror-separator')).toHaveCSS('vertical-align', 'baseline');
		const hidden = await line.screenshot({ caret: 'hide' });
		// The cursor blinks.
		await expect
			.poll(async () => (await line.screenshot({ caret: 'initial' })).equals(hidden))
			.toBe(false);
	} finally {
		await rm(path, { force: true });
	}
});

test('inserts a rendered equation, reopens it and typesets the result', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await page.goto('/');
		await createManuscript(page, path);
		await page.getByLabel('Manuscript body').click();
		await page.getByRole('tab', { name: 'Elements' }).click();
		await page.getByRole('button', { name: 'Equation', exact: true }).click();
		await page.getByLabel('Typst math').fill('x^2 + y^2');
		await expect(page.getByAltText('x^2 + y^2')).toBeVisible();
		const body = page.getByLabel('Manuscript body');
		const equation = body.locator('[data-kind="equation"]');
		const card = page.getByRole('group', { name: 'Equation', exact: true });
		const math = page.getByLabel('Typst math');
		await math.fill('x^2 + y^2 +* ^');
		await expect(card.getByRole('status')).toContainText(/ \(character \d+\)/);
		await expect(page.getByAltText('x^2 + y^2')).toBeVisible();
		await math.fill('x + foo');
		await expect(card.getByRole('status')).toContainText('Unknown variable: foo (character 5)');
		await expect(card.getByRole('status')).toContainText('Hint: ');
		await page.getByRole('button', { name: 'Paragraph', exact: true }).click();
		await expect(card).toHaveCount(0);
		await expect(equation).toHaveText('Unknown variable: foo (character 5)');
		await expect(equation.locator('img')).toBeHidden();
		await equation.click();
		await math.fill('a &= b');
		await math.press('Shift+Enter');
		await math.pressSequentially('&= foo');
		await expect(math).toHaveValue('a &= b \\\n&= foo');
		await expect(card.getByRole('status')).toContainText('(line 2, character 4)');
		// Enter only arranges the source.
		await math.fill('mat(');
		await math.press('Enter');
		await math.pressSequentially('1, 2)');
		await math.press('Enter');
		await expect(math).toHaveValue('mat(\n1, 2)\n');
		// A line that already ends in a backslash gets no second one.
		await math.fill('a \\');
		await math.press('Shift+Enter');
		await expect(math).toHaveValue('a \\\n');
		await expect(math).toBeFocused();
		await math.fill('x^2 + y^2');
		await expect(card.getByRole('status')).toHaveCount(0);
		await page.setViewportSize({ width: 1700, height: 800 });
		await expect
			.poll(async () => {
				const [text, side, node] = [body, card, equation].map((item) => item.boundingBox());
				return (
					(await side)!.x > (await text)!.x + (await text)!.width &&
					Math.abs((await side)!.y - (await node)!.y) < 2
				);
			})
			.toBe(true);
		await card.getByRole('button', { name: 'Inline' }).click();
		await expect(equation).toHaveCount(0);
		await expect(body.locator('p > [data-kind="inlineEquation"] img')).toBeVisible();
		await card.getByRole('button', { name: 'Block' }).click();
		await expect(equation.locator('img')).toBeVisible();
		await page.getByLabel('Close ' + path).click();
		// Closing saves first. Opening the file before that ends would not keep it open.
		await expect(body).toHaveCount(0);
		await page.getByRole('tab', { name: 'Files' }).click();
		await page.locator('aside').getByRole('button', { name: path }).click();
		await expect(page.getByAltText('x^2 + y^2')).toBeVisible();
		await page.getByRole('button', { name: 'Switch to preview' }).click();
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
		await createManuscript(page, path);
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		await body.click();
		await page.keyboard.type('Some text');
		await file.dragTo(body);
		const figure = body.locator('figure');
		await expect(figure).toBeVisible();
		await file.hover();
		await page.mouse.down();
		await body.getByText('Some text').hover({ position: { x: 20, y: 8 } });
		await body.getByText('Some text').hover({ position: { x: 24, y: 8 } });
		const cursor = page.locator('.drop-cursor');
		await expect(cursor).toBeVisible();
		const caret = (await cursor.boundingBox())!;
		expect(caret.height).toBeGreaterThan(caret.width);
		await figure.hover({ position: { x: 20, y: 20 } });
		await figure.hover({ position: { x: 26, y: 26 } });
		await expect(figure).toHaveClass(/drop-target/);
		await expect(cursor).toBeHidden();
		await page.mouse.up();
		await expect(cursor).toHaveCount(0);
		await expect(figure).not.toHaveClass(/drop-target/);
		await expect(figure.locator('img')).toHaveCount(2);
		await page.getByRole('button', { name: 'Start a new row at panel 2' }).click();
		await expect(figure.locator('.panels')).toHaveCount(2);
		await page.getByRole('button', { name: 'Add an image to row 2' }).first().click();
		await figure.locator('.picker').getByRole('button', { name: image }).click();
		await expect(figure.locator('.panels').last().locator('img')).toHaveCount(2);
		const picture = figure.locator('.image').first();
		const before = (await picture.boundingBox())!;
		await picture.hover();
		const corner = (await picture.locator('.corner').boundingBox())!;
		await page.mouse.move(corner.x + 6, corner.y + 6);
		await page.mouse.down();
		await page.mouse.move(corner.x + 6 - before.width / 2, corner.y, { steps: 5 });
		await page.mouse.up();
		const after = (await picture.boundingBox())!;
		expect(after.width / before.width).toBeCloseTo(0.5, 1);
		expect(after.width / after.height).toBeCloseTo(before.width / before.height, 1);
		await expect(page.getByRole('status')).toHaveText('Saved');
		expect(await readFile(path, 'utf8')).toMatch(/"width": ?(49|50|51)\b/);
		await picture.locator('img').click();
		const viewer = page.getByRole('dialog', { name: 'Image ' + image });
		await expect(viewer).toBeVisible();
		const enlarged = viewer.getByRole('img');
		await enlarged.hover();
		await page.mouse.wheel(0, -500);
		await expect(enlarged).toHaveAttribute('style', /scale\(2\.7/);
		await page.keyboard.press('Escape');
		await expect(viewer).toHaveCount(0);
		await page.getByLabel('Figure caption').fill('Optics');
		await page.locator('aside').getByRole('button', { name: bib }).dragTo(body);
		const references = body.locator('[data-kind="bibliography"]');
		await expect(references).toContainText(bib);
		await page.getByRole('tab', { name: 'References' }).click();
		await page.getByRole('button', { name: 'testkey' }).click();
		await expect(body.getByText('[@testkey]')).toBeVisible();
		await expect(references.getByRole('listitem')).toHaveText('[1] A. Test, A Book. Press, 2020.');
		await expect(references.locator('em')).toHaveText('A Book');
		const words = (await references.locator('em').boundingBox())!;
		await page.mouse.move(words.x + 1, words.y + words.height / 2);
		await page.mouse.down();
		await page.mouse.move(words.x + words.width, words.y + words.height / 2, { steps: 4 });
		await page.mouse.up();
		expect(await page.evaluate(() => getSelection()?.toString())).toBe('A Book');
		await body.getByText('Some text').click();
		await page.keyboard.press('End');
		await page.getByRole('tab', { name: 'Outline' }).click();
		await page.getByRole('button', { name: 'Figure 1 Optics' }).waitFor();
		await page.getByRole('button', { name: 'Insert reference to Figure 1' }).click();
		const reference = body.locator('[data-reference-title="[Figure 1]"]');
		await expect(reference).toBeVisible();
		await page.getByRole('button', { name: 'Show where Figure 1 is cited' }).click();
		await page
			.getByRole('list', { name: 'Places that cite Figure 1' })
			.getByRole('button', { name: '[Figure 1]' })
			.click();
		await expect(reference).toHaveClass(/ProseMirror-selectednode/);
		await body.press('ArrowRight');
		await page.getByRole('tab', { name: 'References' }).click();
		await page.getByRole('button', { name: 'Show where @testkey is cited' }).click();
		await expect(page.getByRole('list', { name: 'Places that cite @testkey' })).toContainText(
			'[@testkey]'
		);
		await page.getByRole('tab', { name: 'Outline' }).click();
		await body.press('End');
		await body.press('Enter');
		await page.keyboard.type('Methods');
		await page.getByLabel('Block style').selectOption('1');
		await body.press('End');
		await body.press('Enter');
		await page.getByRole('button', { name: 'Insert reference to Methods' }).click();
		await expect(body.locator('[data-reference-title="[Methods]"]')).toBeVisible();
		await page.getByRole('tab', { name: 'Document' }).click();
		await page.getByLabel('Section numbers').selectOption('1.a');
		const number = await body
			.locator('h1')
			.evaluate((heading) => getComputedStyle(heading, '::before').content);
		expect(number).toContain('1');
		await page.getByRole('tab', { name: 'Outline' }).click();
		await expect(page.getByRole('button', { name: '1. Methods', exact: true })).toBeVisible();
		await page.getByRole('tab', { name: 'Elements' }).click();
		const element = page.getByRole('button', { name: 'References', exact: true });
		await element.dragTo(body.locator('h1'));
		await expect(references).toHaveCount(2);
		await expect(figure).toBeVisible();
		await expect(page.getByRole('status')).toHaveText('Saved');
		await page.getByRole('button', { name: 'Switch to preview' }).click();
		await expect(page.getByTitle('PDF preview')).toBeVisible();
		await page.getByRole('tab', { name: 'Files' }).click();
		await file.click();
		await expect(page.getByRole('tab', { name: 'Elements' })).toBeVisible();
		const imagePreview = page
			.locator('article:not([aria-label="Second pane"] *)')
			.getByRole('img', { name: image, exact: true });
		await expect(imagePreview).toBeVisible();
		const splitRight = page.getByRole('button', { name: 'Split right' });
		await expect(splitRight).toHaveCount(0);
		await page
			.getByRole('navigation', { name: 'Open files' })
			.getByRole('button', { name: path, exact: true })
			.click({ button: 'right' });
		await splitRight.click();
		await expect(imagePreview).toBeVisible();
		await expect(page.getByLabel('Second pane').getByText('Read-only')).toBeVisible();
		await page.getByLabel('Second pane').getByText(path).click({ button: 'middle' });
		await expect(page.getByLabel('Second pane')).toHaveCount(0);
		await page.getByLabel('Close ' + path).click();
		await expect(body).toHaveCount(0);
	} finally {
		for (const f of [path, image, bib]) await rm(f, { force: true });
	}
});

test('scrolls to search matches and moves figures into the margin', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	const image = path.replace('typdoc', 'svg');
	const figure = (id: string) => ({
		type: 'figure',
		attrs: {
			id,
			caption: id,
			panels: [{ src: image, width: 25, breakBefore: false }]
		}
	});
	const paragraph = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
	await writeFile(
		image,
		'<svg xmlns="http://www.w3.org/2000/svg" width="100" height="90"><rect width="100" height="90"/></svg>'
	);
	await writeFile(
		path,
		JSON.stringify({
			schemaVersion: 5,
			metadata: { authors: [], language: 'en' },
			publication: { template: 'default', options: {} },
			content: {
				type: 'doc',
				content: [
					paragraph('Before'),
					figure('one'),
					figure('two'),
					...Array.from({ length: 60 }, () => paragraph('Filler text')),
					paragraph('The hidden Needle')
				]
			}
		})
	);
	try {
		await page.setViewportSize({ width: 1500, height: 800 });
		await page.goto('/?open=' + path);
		const body = page.getByLabel('Manuscript body');
		const text = body.getByText('Before');
		await expect(body.locator('figure img')).toHaveCount(2);
		await page.getByRole('tab', { name: 'Document' }).click();
		const toggle = page.getByRole('checkbox', { name: 'Show figures in the margin' });
		const inline = (await body.locator('figure .image').first().boundingBox())!;
		await toggle.check();
		await expect(toggle).toBeChecked();
		const box = async (name: string) =>
			(await body
				.locator('figure')
				.nth(name === 'one' ? 0 : 1)
				.boundingBox())!;
		await expect.poll(async () => (await box('two')).y - (await box('one')).y).toBeGreaterThan(90);
		const column = (await text.boundingBox())!;
		expect((await box('one')).x).toBeGreaterThan(column.x + column.width);
		const margin = body.locator('figure .image').first();
		expect((await margin.boundingBox())!.width).toBeCloseTo(inline.width, 0);
		await margin.hover();
		const edge = (await margin.locator('.edge').boundingBox())!;
		await page.mouse.move(edge.x + 4, edge.y + 20);
		await page.mouse.down();
		await page.mouse.move(edge.x + 34, edge.y + 20, { steps: 3 });
		await page.mouse.up();
		await expect
			.poll(async () => Math.abs((await margin.boundingBox())!.width - inline.width - 30))
			.toBeLessThan(5);
		await page.reload();
		await expect(toggle).toBeChecked();
		await toggle.uncheck();
		const { x, width } = (await text.boundingBox())!;
		const pageEdge = page.getByRole('slider', { name: 'Page position', exact: true });
		const grip = (await pageEdge.boundingBox())!;
		await page.mouse.move(grip.x + 5, 400);
		await page.mouse.down();
		await page.mouse.move(grip.x - 25, 400, { steps: 3 });
		await page.mouse.up();
		const moved = (await text.boundingBox())!;
		expect(moved.x).toBeCloseTo(x - 30, 0);
		expect(moved.width).toBeCloseTo(width, 0);
		await page.mouse.move(grip.x - 25, 400);
		await page.mouse.down();
		await page.mouse.move(0, 400, { steps: 3 });
		await page.mouse.up();
		await expect(pageEdge).toHaveAttribute('aria-valuenow', '-100');
		await page.reload();
		await expect(pageEdge).toHaveAttribute('aria-valuenow', '-100');
		await pageEdge.dblclick();
		await expect.poll(async () => (await text.boundingBox())!.x).toBeCloseTo(x, 0);
		const zoom = page.getByRole('button', { name: 'Zoom' });
		await zoom.click();
		await page.getByLabel('Zoom level').fill('80');
		await expect(body).toHaveCSS('font-size', '12.8px');
		expect((await text.boundingBox())!.width / width).toBeCloseTo(0.8, 1);
		await page.reload();
		await expect(body).toHaveCSS('font-size', '12.8px');
		await expect(page.getByLabel('Zoom level')).toHaveCount(0);
		await expect(zoom).toHaveText('80%');
		await zoom.click();
		await page.getByLabel('Zoom level').dblclick();
		await expect(body).toHaveCSS('font-size', '16px');

		const needle = body.locator('.current-match');
		await expect(body.getByText('Needle')).not.toBeInViewport();
		await page.keyboard.press('Control+f');
		await page.getByLabel('Find text').fill('needle');
		await expect(needle).toHaveText('Needle');
		await expect(needle).toBeInViewport();
		await expect(page.getByLabel('Find text')).toBeInViewport();
		await page.getByRole('button', { name: 'Close find' }).click();
		await expect(needle).toHaveCount(0);
	} finally {
		await rm(path, { force: true });
		await rm(image, { force: true });
	}
});
