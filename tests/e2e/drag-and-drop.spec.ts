import { expect, test } from './test.js';
import { randomUUID } from 'node:crypto';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { createManuscript } from './manuscript.js';

test('drops a title above or below a line, wherever the pointer is along it', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await page.goto('/');
		await createManuscript(page, path);
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		await body.click();
		await page.keyboard.type('Word');
		await page.getByRole('tab', { name: 'Elements' }).click();
		const title = page.getByRole('button', { name: 'Title', exact: true });
		const cursor = page.locator('.drop-cursor');
		const line = (await body.locator('p').first().boundingBox())!;
		for (const x of [4, line.width / 2, line.width - 4]) {
			for (const above of [true, false]) {
				await title.hover();
				await page.mouse.down();
				const y = line.y + (above ? 4 : line.height - 4);
				await page.mouse.move(line.x + x, y);
				await page.mouse.move(line.x + x + 1, y);
				await expect(cursor).toHaveCount(1);
				const shown = (await cursor.boundingBox())!;
				expect(shown.width).toBeGreaterThan(shown.height);
				expect(shown.y < line.y + line.height / 2).toBe(above);
				await page.mouse.up();
				await expect(cursor).toHaveCount(0);
				const first = body.locator(':scope > :not(.fold-mark)').first();
				await expect(body.locator('[data-kind="title"]')).toHaveCount(1);
				if (above) await expect(first).toHaveAttribute('data-kind', 'title');
				else await expect(first).toHaveText('Word');
				await page.keyboard.press('Control+z');
				await expect(body.locator('[data-kind="title"]')).toHaveCount(0);
				await expect(body).toContainText('Word');
			}
		}
	} finally {
		await rm(path, { force: true });
	}
});

test('drags headings between blocks, and converts the selected text on a click', async ({
	page
}) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await page.goto('/');
		await createManuscript(page, path);
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		await body.click();
		await page.keyboard.type('Word');
		await page.getByRole('tab', { name: 'Elements' }).click();
		await page.getByRole('button', { name: 'Authors', exact: true }).click();
		await body.locator('[data-kind="authors"]').dragTo(body.locator('p').first(), {
			sourcePosition: { x: 3, y: 3 },
			targetPosition: { x: 9, y: 4 }
		});
		await expect(body.locator('[data-kind="authors"] + p')).toHaveText('Word');
		const word = body.locator(':scope > p', { hasText: 'Word' });
		const element = (name: string) => page.getByRole('button', { name, exact: true });
		const line = (await word.boundingBox())!;
		const right = line.width - 9;
		await element('Heading 1').dragTo(word, { targetPosition: { x: right, y: 4 } });
		await page.keyboard.type('Above');
		await expect(body.locator('[data-kind="authors"] + .fold-mark + h1')).toHaveText('Above');
		await element('Heading 2').dragTo(word, { targetPosition: { x: right, y: line.height - 4 } });
		await page.keyboard.type('Below');
		await expect(body.locator('h1 + p')).toHaveText('Word');
		await expect(body.locator('p + h2')).toHaveText('Below');
		await word.click();
		await element('Heading 3').click();
		await expect(body.locator('h1 + h3')).toHaveText('Word');
		const ghost = (level: string) =>
			body
				.locator(level)
				.last()
				.evaluate((heading) => getComputedStyle(heading, '::before').content);
		expect(await ghost('h3')).toBe('none');
		// An empty line is replaced, also from the space below the last one.
		await body.locator('h2').click();
		await page.keyboard.press('End');
		await page.keyboard.press('Enter');
		await expect(body.locator('h2 + p')).toHaveText('');
		const blocks = body.locator(':scope > :not(.fold-mark)');
		const count = await blocks.count();
		const empty = (await body.locator('h2 + p').boundingBox())!;
		await element('Heading 3').hover();
		await page.mouse.down();
		for (const x of [40, 41]) await page.mouse.move(empty.x + x, empty.y + empty.height + 20);
		const target = page.locator('.sheet > .drop-target');
		await expect(target).toBeVisible();
		await page.mouse.up();
		await expect(target).toHaveCount(0);
		await expect(blocks).toHaveCount(count);
		await expect(body.locator('h2 + h3')).toHaveText('');
		expect(await ghost('h3')).toBe('"Heading 3"');
		await page.keyboard.type('Last');
		await expect(body.locator('h2 + h3')).toHaveText('Last');
		expect(await ghost('h3')).toBe('none');
	} finally {
		await rm(path, { force: true });
	}
});

test('moves blocks above or below a line without losing them or their references', async ({
	page
}) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await page.goto('/');
		await createManuscript(page, path);
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		await body.click();
		await page.keyboard.type('Word');
		await page.getByRole('tab', { name: 'Elements' }).click();
		await page.getByRole('button', { name: 'Authors', exact: true }).click();
		await page.getByRole('button', { name: 'Figure', exact: true }).click();
		const word = body.locator(':scope > p', { hasText: 'Word' });
		await word.click();
		await page.keyboard.press('End');
		await page.getByRole('tab', { name: 'Outline' }).click();
		await page
			.locator('aside')
			.getByRole('button', { name: /^Figure 1/ })
			.dragTo(word);
		const reference = body.locator('[data-kind="crossReference"]');
		await expect(reference).toHaveAttribute('data-reference-title', /Figure 1/);
		const cursor = page.locator('.drop-cursor');
		for (const kind of ['authors', 'figure']) {
			const block = body.locator('[data-kind="' + kind + '"]');
			for (const above of [true, false, true]) {
				await block.hover({ position: { x: 3, y: 3 } });
				await page.mouse.down();
				const line = (await word.boundingBox())!;
				const y = line.y + (above ? 4 : line.height - 4);
				await page.mouse.move(line.x + line.width - 9, y);
				await page.mouse.move(line.x + line.width - 8, y);
				await expect(cursor).toHaveCount(1);
				await page.mouse.up();
				await expect(cursor).toHaveCount(0);
				await expect(block).toHaveCount(1);
				const next = body.locator('[data-kind="' + kind + '"] + p', { hasText: 'Word' });
				const previous = body.locator('p + [data-kind="' + kind + '"]');
				await expect(above ? next : previous).toHaveCount(1);
				await expect(reference).toHaveAttribute('data-reference-title', /Figure 1/);
			}
		}
	} finally {
		await rm(path, { force: true });
	}
});

test('inserts references to a figure from its caption by clicking and dragging', async ({
	page
}) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await page.goto('/');
		await createManuscript(page, path);
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		await body.click();
		await page.keyboard.type('See');
		await page.getByRole('tab', { name: 'Elements' }).click();
		await page.getByRole('button', { name: 'Figure', exact: true }).click();
		const line = body.locator(':scope > p', { hasText: 'See' });
		const figure = body.locator('figure');
		const button = figure.getByRole('button', { name: 'Insert a reference to this figure' });
		const references = line.locator('[data-kind="crossReference"]');
		await line.click();
		await page.keyboard.press('End');
		await expect(button.locator('..')).toHaveCSS('opacity', '0');
		await button.click();
		await expect(references).toHaveCount(1);
		await expect(references).toHaveAttribute('data-reference-title', '[Figure 1]');
		await expect(body.locator('[data-kind="crossReference"]')).toHaveCount(1);
		await button.dragTo(line, { targetPosition: { x: 2, y: 10 } });
		await expect(references).toHaveCount(2);
		await expect(line).toHaveText(/^.+See/);
		// The figure stays where it was.
		await expect(body.locator('p + figure')).toHaveCount(1);
		await expect(figure).toHaveCount(1);
	} finally {
		await rm(path, { force: true });
	}
});

test.describe('with slow frames', () => {
	test.use({ slowFrames: true });

	test('accepts text right after a click on an element or style', async ({ page }) => {
		const path = 'test-' + randomUUID() + '.typdoc';
		try {
			await page.goto('/');
			await createManuscript(page, path);
			const body = page.getByLabel('Manuscript body');
			await expect(body).toBeEditable();
			await body.click();
			await page.getByRole('tab', { name: 'Elements' }).click();
			await page.getByRole('button', { name: 'Heading 1', exact: true }).click();
			await page.keyboard.type('Methods');
			await expect(body.locator('h1')).toHaveText('Methods');
			await page.keyboard.press('Enter');
			await page.getByRole('button', { name: 'Code block', exact: true }).click();
			await page.keyboard.type(' a = 1');
			await expect(body.locator('pre')).toContainText(' a = 1');
			await page.getByRole('button', { name: 'Paragraph', exact: true }).click();
			await page.getByRole('button', { name: 'Inline math', exact: true }).click();
			await page.keyboard.type('x^2');
			await expect(page.getByLabel('Typst math')).toHaveValue('x^2');
			// Nothing takes the focus later.
			await page.getByRole('button', { name: 'Authors', exact: true }).click();
			const authors = page.getByRole('textbox', { name: 'Authors', exact: true });
			await authors.click();
			await page.waitForTimeout(500);
			await page.keyboard.type('Ada');
			await expect(authors).toHaveText('Ada');
		} finally {
			await rm(path, { force: true });
		}
	});
});

test('inserts references to a section from its heading by clicking and dragging', async ({
	page
}) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await page.goto('/');
		await createManuscript(page, path);
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		await body.click();
		await page.keyboard.type('See');
		await page.keyboard.press('Enter');
		await page.getByRole('tab', { name: 'Elements' }).click();
		await page.getByRole('button', { name: 'Heading 1', exact: true }).click();
		const heading = body.locator('h1');
		const button = heading.getByRole('button', { name: 'Insert a reference to this section' });
		await expect(button).toHaveCount(0);
		await expect(body).toBeFocused();
		await page.keyboard.type('Methods');
		const line = body.locator(':scope > p', { hasText: 'See' });
		const references = line.locator('[data-kind="crossReference"]');
		await line.click();
		await page.keyboard.press('End');
		await expect(button).toHaveCSS('opacity', '0');
		const before = (await heading.boundingBox())!;
		await heading.hover();
		await expect(button).toHaveCSS('opacity', '1');
		const box = (await button.boundingBox())!;
		expect(box.x).toBeLessThan(before.x + 200);
		expect(box.y + box.height / 2).toBeGreaterThan(before.y);
		expect(box.y + box.height / 2).toBeLessThan(before.y + before.height);
		await button.click();
		await expect(references).toHaveCount(1);
		await expect(references).toHaveAttribute('data-reference-title', '[Methods]');
		await button.dragTo(line, { targetPosition: { x: 2, y: 10 } });
		await expect(references).toHaveCount(2);
		await expect(line).toHaveText(/^.+See/);
		// The heading can still be edited at its end.
		await heading.click();
		await page.keyboard.press('End');
		await page.keyboard.type(' used');
		await expect(heading).toHaveText('Methods used');
		await page.keyboard.press('Backspace');
		await expect(heading).toHaveText('Methods use');
		await page.keyboard.press('Enter');
		await page.keyboard.type('Next');
		await expect(body.locator('h1 + p')).toHaveText('Next');
	} finally {
		await rm(path, { force: true });
	}
});

test('scrolls while something is dragged to the top or bottom of the page', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	const paragraphs = Array.from({ length: 60 }, (_, i) => ({
		type: 'paragraph',
		content: [{ type: 'text', text: 'Line ' + (i + 1) }]
	}));
	const manuscript = {
		schemaVersion: 10,
		metadata: { authors: [], language: 'en' },
		publication: { template: 'default', options: { fontSize: 11 } },
		content: { type: 'doc', content: paragraphs }
	};
	try {
		await writeFile(path, JSON.stringify(manuscript));
		await page.goto('/?open=' + path);
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		const area = page.locator('article');
		const top = () => area.evaluate((element) => element.scrollTop);
		const end = await area.evaluate((element) => element.scrollHeight - element.clientHeight);
		const box = (await area.boundingBox())!;
		const x = box.x + box.width / 2;
		await page.getByRole('tab', { name: 'Elements' }).click();
		await page.getByRole('button', { name: 'Figure', exact: true }).hover();
		await page.mouse.down();
		// The middle of the page does not scroll.
		for (const shift of [0, 1, 2]) await page.mouse.move(x + shift, box.y + box.height / 2);
		await page.waitForTimeout(200);
		expect(await top()).toBe(0);
		let shift = 0;
		// Browsers repeat the event while the pointer rests, unlike this mouse.
		const rest = async (y: number) => {
			await page.mouse.move(x + (shift = 1 - shift), y);
			return top();
		};
		await expect
			.poll(() => rest(box.y + box.height - 40), { intervals: [50] })
			.toBeGreaterThan(100);
		// The status bar below the page counts as its edge.
		await expect
			.poll(() => rest(box.y + box.height + 10), { intervals: [50] })
			.toBeGreaterThan(end - 2);
		// Near the edge of this zone it is slow, above all with slow frames.
		await expect.poll(() => rest(box.y + 60), { intervals: [50], timeout: 15000 }).toBeLessThan(2);
		await expect
			.poll(() => rest(box.y + box.height - 10), { intervals: [50] })
			.toBeGreaterThan(400);
		// It stops in the middle, once the browser has reported the movement.
		await expect
			.poll(async () => {
				const before = await rest(box.y + box.height / 2);
				await page.waitForTimeout(200);
				return (await top()) - before;
			})
			.toBe(0);
		expect(await top()).toBeLessThan(end - 2);
		await page.mouse.up();
		await expect(body.locator('figure')).toBeInViewport();
		await expect(body.locator('p')).toHaveCount(60);
	} finally {
		await rm(path, { force: true });
	}
});

test('keeps every block when a file is dropped after a block was moved', async ({ page }) => {
	const base = 'test-' + randomUUID();
	const path = base + '.typdoc';
	const bib = base + '.bib';
	const paragraph = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
	const equation = (source: string) => ({ type: 'equation', attrs: { id: source, source } });
	const manuscript = {
		schemaVersion: 10,
		metadata: { authors: [], language: 'en' },
		publication: { template: 'preprint', options: { fontSize: 10 } },
		content: {
			type: 'doc',
			content: [paragraph('First'), equation('x'), equation('y'), paragraph('Last')]
		}
	};
	try {
		await writeFile(bib, '');
		// The card of the selected equation goes beside the text, away from the drop target.
		await page.setViewportSize({ width: 1700, height: 800 });
		await writeFile(path, JSON.stringify(manuscript));
		await page.goto('/');
		const files = page.locator('aside');
		await files.getByRole('button', { name: path }).click();
		const body = page.getByLabel('Manuscript body');
		const equations = body.locator('[data-kind="equation"] img');
		await expect(equations).toHaveCount(2);
		// Moving the second equation changes its number, which recreates its element.
		await body
			.locator('[data-kind="equation"]')
			.last()
			.dragTo(body.getByText('First'), { targetPosition: { x: 9, y: 4 } });
		await expect(equations.first()).toHaveAttribute('alt', 'y');
		await files.getByRole('button', { name: bib, exact: true }).dragTo(body.getByText('Last'));
		await expect(body.locator('[data-kind="bibliography"]')).toHaveCount(1);
		// Tiptap deletes the selection shortly after the drop, and long before the next save.
		await expect.poll(() => readFile(path, 'utf8')).toContain(bib);
		await expect(body.locator('[data-kind="bibliography"]')).toHaveCount(1);
		await expect(equations).toHaveCount(2);
	} finally {
		for (const file of [path, bib]) await rm(file, { force: true });
	}
});
