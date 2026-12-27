import { test, expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';

async function createManuscript(page: Page, path: string) {
	const root = page.locator('button[data-path="."]');
	await root.hover();
	await root
		.locator('..')
		.getByRole('button', { name: /^New manuscript in / })
		.click();
	const filename = page.getByLabel('Manuscript filename');
	await filename.fill(path);
	await filename.press('Enter');
}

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
		await page.waitForTimeout(700);
		await page.keyboard.type(' Lovelace');
		await expect(authors).toHaveValue('Ada Lovelace');
		const undo = page.getByRole('button', { name: 'Undo', exact: true });
		await undo.click();
		await expect(authors).toHaveValue('Ada');
		await undo.click();
		await expect(authors).toHaveValue('');
		await page.getByRole('button', { name: 'Redo', exact: true }).click();
		await expect(authors).toHaveValue('Ada');
		await authors.press('Control+Shift+z');
		await expect(authors).toHaveValue('Ada Lovelace');
		await authors.press('Control+z');
		await expect(authors).toHaveValue('Ada');
		await expect(page.getByRole('status')).toHaveText('Saved');
		expect(await readFile(path, 'utf8')).toContain('"Ada"');

		// Names are saved without any other edit.
		await page.reload();
		await expect(authors).toHaveValue('Ada');
		await authors.fill('Grace');
		await expect.poll(() => readFile(path, 'utf8')).toContain('"Grace"');
		await expect(page.getByRole('status')).toHaveText('Saved');
		await authors.press('Control+z');
		await expect.poll(() => readFile(path, 'utf8')).toContain('"Ada"');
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

test('writes, saves and reopens a manuscript', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await page.goto('/');
		await createManuscript(page, path);
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		const titles = body.locator('[data-kind="title"]');
		const counts = page.getByRole('contentinfo').getByLabel('Manuscript counts');
		await expect(counts).toHaveText('0 words · 0 characters');
		await expect(titles).toHaveCount(0);
		await page.getByRole('tab', { name: 'Elements' }).click();
		const titleElement = page.getByRole('button', { name: 'Title', exact: true });
		await titleElement.dragTo(body, { targetPosition: { x: 10, y: 10 } });
		await expect(titles).toHaveCount(1);
		await page.keyboard.insertText('Light & λ');
		await expect(titles.first()).toHaveText('Light & λ');
		await expect(counts).toContainText('3 words');
		await page.keyboard.press('Enter');
		await page.keyboard.type('Introduction');
		await page.getByLabel('Block style').selectOption('1');
		await titleElement.dragTo(body.getByRole('heading', { name: 'Introduction' }));
		await expect(titles).toHaveCount(2);
		await page.keyboard.insertText('Second title');
		await expect(titles).toHaveText(['Light & λ', 'Second title']);
		await page.keyboard.press('Control+s');
		await expect(page.getByRole('status')).toHaveText('Saved');
		await page.getByLabel('Close ' + path).click();
		await page.locator('aside').getByRole('button', { name: path }).click();
		await expect(body.getByRole('heading', { name: 'Introduction' })).toBeVisible();
		await expect(titles).toHaveText(['Light & λ', 'Second title']);
		const previewButton = page.getByRole('button', { name: 'Switch to preview' });
		await expect(previewButton).toBeVisible();
		const previewTooltip = page.getByText('Switch to preview', { exact: true });
		await expect(previewTooltip).toBeHidden();
		await previewButton.hover();
		await expect(previewTooltip).toBeInViewport();
		await previewButton.click();
		const back = page.getByRole('button', { name: 'Back to editor', exact: true });
		await expect(back).toBeInViewport();
		await expect(page.getByTitle('PDF preview')).toBeVisible();
		await page.getByLabel('Template').selectOption('preprint');
		for (const format of ['pdf', 'typ', 'zip', 'html']) {
			await page.getByLabel('Export format').selectOption(format);
			await expect(page.getByTitle('PDF preview')).toHaveCount(format === 'pdf' ? 1 : 0);
			if (format === 'typ' || format === 'zip')
				await expect(page.getByRole('region', { name: 'Typst source' })).toContainText(
					'#let manuscript-title = "Light & λ"'
				);
			await expect(page.getByLabel('Template')).toHaveValue('preprint');
			if (format === 'html') {
				const exported = page.frameLocator('[title="HTML preview"]');
				await expect(exported.getByRole('heading', { name: 'Introduction' })).toBeVisible();
				await expect(exported.locator('h1').first()).toHaveCSS('text-align', 'center');
			}
			const waiting = page.waitForEvent('download', { timeout: 8000 });
			await page.getByRole('button', { name: 'Download', exact: true }).click();
			const file = await waiting;
			expect(await file.failure()).toBeNull();
			const bytes = await readFile(await file.path());
			if (format === 'pdf') expect(bytes.toString('ascii', 0, 4)).toBe('%PDF');
			else if (format === 'zip') expect(bytes.toString('ascii', 0, 2)).toBe('PK');
			else {
				expect(bytes.toString()).toContain('Introduction');
				expect(bytes.toString()).toContain('Second title');
			}
		}
		const elements = page.getByRole('tab', { name: 'Elements' });
		await expect(elements).toHaveCount(0);
		await page.getByRole('button', { name: 'Switch to editor' }).click();
		await expect(elements).toBeVisible();
		await previewButton.click();
		// The outline leads back to the editor.
		await page.getByRole('tab', { name: 'Outline' }).click();
		await page.getByRole('button', { name: 'Introduction', exact: true }).click();
		await expect(body).toBeVisible();
		await previewButton.click();
		await back.click();
		await expect(page.getByTitle('PDF preview')).toHaveCount(0);
		await expect(titles).toHaveText(['Light & λ', 'Second title']);
		await page.getByLabel('Close ' + path).click();
		await expect(body).toHaveCount(0);
	} finally {
		await rm(path, { force: true });
	}
});

test('restores open files and the active tab after a reload', async ({ page }) => {
	const first = 'test-' + randomUUID() + '.typdoc';
	const second = 'test-' + randomUUID() + ' & λ.typdoc';
	const tabs = page.getByRole('navigation', { name: 'Open files' });
	const body = page.getByLabel('Manuscript body').filter({ visible: true });
	try {
		await page.goto('/');
		await createManuscript(page, first);
		await expect(body).toBeEditable();
		await body.fill('Kept after reload');
		await expect(page.getByRole('status').filter({ visible: true })).toHaveText('Saved');
		await createManuscript(page, second);
		await expect(tabs.getByTitle(second)).toBeVisible();
		await tabs.getByTitle(first).click();
		await page.reload();
		await expect(tabs.getByTitle(first)).toBeVisible();
		await expect(tabs.getByTitle(second)).toBeVisible();
		await expect(body).toHaveText('Kept after reload');
		await expect(body).toBeEditable();
		await page.getByLabel('Close ' + first).click();
		await tabs.getByTitle(second).click({ button: 'middle' });
		await expect(tabs).toHaveCount(0);
		await expect(page).toHaveURL('/');
	} finally {
		await rm(first, { force: true });
		await rm(second, { force: true });
	}
});

test('keeps both versions when the file changes on disk during editing', async ({ page }) => {
	const folder = 'test-' + randomUUID();
	const path = folder + '/paper.typdoc';
	await mkdir(folder);
	try {
		await page.goto('/');
		await createManuscript(page, folder + '.typdoc');
		await expect(page.getByLabel('Manuscript body')).toBeEditable();
		await page.goto('about:blank');
		await rename(folder + '.typdoc', path);
		await page.goto('/?open=' + path);
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		await body.fill('First');
		await expect(page.getByRole('status')).toHaveText('Saved');
		const other = (await readFile(path, 'utf8')).replace('First', 'From elsewhere');
		await writeFile(path, other);
		await body.fill('Mine');
		const conflict = page.getByRole('alert').filter({ hasText: 'changed somewhere else' });
		await expect(conflict).toBeVisible();
		await expect(page.getByRole('button', { name: 'Retry save' })).toHaveCount(0);
		expect(await readFile(path, 'utf8')).toBe(other);
		await conflict.getByRole('button', { name: 'Keep mine' }).click();
		await expect(page.getByRole('status')).toHaveText('Saved');
		await expect(conflict).toHaveCount(0);
		expect(await readFile(path, 'utf8')).toContain('Mine');
		const kept = (await readdir(folder)).filter((name) => name.includes('other version'));
		expect(kept).toHaveLength(1);
		expect(await readFile(folder + '/' + kept[0], 'utf8')).toBe(other);

		await writeFile(path, other);
		await body.fill('Mine again');
		await conflict.getByRole('button', { name: 'Use the other version' }).click();
		await expect(body).toHaveText('From elsewhere');
		await expect(page.getByRole('button', { name: 'Restore draft' })).toBeVisible();
		expect(await readFile(path, 'utf8')).toBe(other);
	} finally {
		await page.goto('about:blank');
		await rm(folder, { recursive: true, force: true });
		await rm(folder + '.typdoc', { force: true });
	}
});

test('offers to retry only after a failed save', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	const retry = page.getByRole('button', { name: 'Retry save' });
	const status = page.getByRole('status');
	try {
		await page.goto('/');
		await createManuscript(page, path);
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		await expect(retry).toHaveCount(0);
		await page.route('**/api/document', (route) =>
			(route.request().postDataJSON() as { action: string }).action === 'save'
				? route.abort()
				: route.continue()
		);
		await body.fill('Saved on retry');
		await expect(status).toHaveText('Save failed');
		await page.unroute('**/api/document');
		await retry.click();
		await expect(status).toHaveText('Saved');
		await expect(retry).toHaveCount(0);
		expect(await readFile(path, 'utf8')).toContain('Saved on retry');
	} finally {
		await rm(path, { force: true });
	}
});

test('autosaves and fences the prior writer after takeover', async ({ page, context }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	const second = await context.newPage();
	try {
		await page.goto('/');
		await createManuscript(page, path);
		await expect(page.getByLabel('Manuscript body')).toBeEditable();
		await page.getByRole('tab', { name: 'Elements' }).click();
		await page.getByRole('button', { name: 'Title', exact: true }).click();
		await page.keyboard.insertText('Saved via debounce');
		await expect(page.getByRole('status')).toHaveText('Saved');
		await second.goto('/');
		await second.locator('aside').getByRole('button', { name: path }).click();
		const recoveredTitle = second.locator('[data-kind="title"]');
		await expect(recoveredTitle).toHaveText('Saved via debounce');
		await second.getByRole('button', { name: 'Take control' }).click();
		await expect(second.getByRole('status')).toHaveText('Saved');
		await page.locator('[data-kind="title"]').fill('Recovered title');
		await expect(page.getByText('Download unsaved copy')).toBeVisible();
		await second.getByLabel('Close ' + path).click();
		await second.locator('aside').getByRole('button', { name: path }).click();
		await expect(second.getByText('Restore draft')).toBeVisible();
		await second.getByText('Restore draft').click();
		await expect(recoveredTitle).toHaveText('Recovered title');
		await second.getByLabel('Close ' + path).click();
		await expect(recoveredTitle).toHaveCount(0);
	} finally {
		await second.close();
		await rm(path, { force: true });
	}
});

test('keeps the scroll position when the first click is on an equation', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	const paragraphs = Array.from({ length: 80 }, (_, i) => ({
		type: 'paragraph',
		content: [{ type: 'text', text: 'Paragraph ' + i }]
	}));
	const manuscript = {
		schemaVersion: 7,
		metadata: { authors: ['You'], language: 'en' },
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

test('numbers the references block like a heading', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await page.addInitScript(() => localStorage.setItem('typstdocs.headingNumbers', 'decimal'));
		await page.goto('/');
		await createManuscript(page, path);
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		await body.click();
		await page.getByRole('tab', { name: 'Elements' }).click();
		await page.getByRole('button', { name: 'Heading 1', exact: true }).click();
		await page.keyboard.type('Introduction');
		await page.getByRole('button', { name: 'References', exact: true }).click();
		const title = body.locator('[data-kind="bibliography"] strong');
		const number = () => title.evaluate((element) => getComputedStyle(element, '::before').content);
		await expect.poll(number).toContain('2.');
		await page.getByRole('tab', { name: 'Outline' }).click();
		await expect(page.getByRole('button', { name: '2. References', exact: true })).toBeVisible();
		await page.getByRole('tab', { name: 'Elements' }).click();
		await body.locator('h1').click();
		await page.getByRole('button', { name: 'Paragraph', exact: true }).click();
		await expect.poll(number).toContain('1.');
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
		schemaVersion: 7,
		metadata: { authors: ['You'], language: 'en' },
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
		// Tiptap deletes the selection shortly after the drop.
		await page.waitForTimeout(200);
		await expect(body.locator('[data-kind="bibliography"]')).toHaveCount(1);
		await expect(equations).toHaveCount(2);
	} finally {
		for (const file of [path, bib]) await rm(file, { force: true });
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

test('edits authors and BibTeX files inline and chooses between references blocks', async ({
	page
}) => {
	const base = 'test-' + randomUUID();
	const path = base + '.typdoc';
	const bib = base + '.bib';
	const existing = base + '-existing.bib';
	const entry = '@book{newkey, title={A Book}, author={Test, Alice}, year={2020}}';
	await writeFile(existing, '@book{existingkey, title={Existing}}', { flag: 'wx' });
	try {
		await page.goto('/');
		await createManuscript(page, path);
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		const pane = page.getByRole('complementary', { name: 'Right sidebar' });
		const elements = pane.getByRole('tab', { name: 'Elements' });
		const referencesTab = pane.getByRole('tab', { name: 'References' });
		await elements.click();
		await pane.getByRole('button', { name: 'Authors' }).click();
		const authors = body.getByLabel('Authors');
		await authors.fill('Ada Lovelace');
		await authors.press('Enter');
		await authors.pressSequentially('Alan Turing');
		await expect(authors).toHaveValue('Ada Lovelace\nAlan Turing');

		const blocks = body.locator('[data-kind="bibliography"]');
		const element = pane.getByRole('button', { name: 'References', exact: true });
		await element.click();
		await blocks.getByRole('button', { name: 'Browse workspace' }).click();
		await blocks.getByRole('button', { name: existing, exact: true }).click();
		await expect(blocks.getByLabel('BibTeX file')).toHaveCount(0);
		await referencesTab.click();
		const choice = pane.getByLabel('References block');
		await expect(pane.getByRole('button', { name: 'existingkey' })).toBeVisible();
		await expect(choice).toHaveCount(0);

		await elements.click();
		await element.click();
		await expect(blocks).toHaveCount(2);
		await page.getByRole('tab', { name: 'Outline' }).click();
		const listed = page
			.getByRole('complementary', { name: 'Left sidebar' })
			.getByRole('button', { name: 'References', exact: true });
		await expect(listed).toHaveCount(2);
		await expect(page.getByRole('button', { name: 'Insert reference to References' })).toHaveCount(
			0
		);
		await listed.first().click();
		await expect(blocks.first()).toBeInViewport();
		await blocks.getByLabel('BibTeX file').fill(bib);
		await blocks.getByRole('button', { name: 'Use or create file' }).click();
		const source = body.getByLabel('BibTeX source of ' + bib);
		await expect(source).toHaveValue('');
		await expect.poll(() => readFile(bib, 'utf8')).toBe('');
		await source.fill(entry);
		await source.press('Control+s');
		await expect(body.getByText('BibTeX saved')).toBeVisible();

		await referencesTab.click();
		await choice.selectOption(bib);
		const citation = pane.getByRole('button', { name: 'newkey' });
		await expect(citation).toBeVisible();
		await expect(pane.getByRole('button', { name: 'existingkey' })).toHaveCount(0);
		await citation.click();
		await expect(body.getByText('[@newkey]')).toBeVisible();
		const cited = body.locator('[data-kind="citation"]');
		const card = page.getByRole('group', { name: 'Citation', exact: true });
		await cited.click();
		await card.getByRole('button', { name: 'Prose' }).click();
		await expect(cited).toHaveText('@newkey');
		await card.getByLabel('Page or section').fill('p. 12');
		await expect(cited).toHaveText('@newkey [p. 12]');
		await card.getByRole('button', { name: 'Parenthetical' }).click();
		await expect(cited).toHaveText('[@newkey, p. 12]');
		await card.getByLabel('Page or section').press('Enter');
		await expect(body).toBeFocused();
		await choice.selectOption(existing);
		await pane.getByRole('button', { name: '@existingkey', exact: true }).click();
		// Numbers continue across blocks, as in exports.
		await expect(blocks.first().getByRole('listitem')).toHaveText(/^\[1\]/);
		await expect(blocks.last().getByRole('listitem')).toHaveText(/^\[2\]/);

		await writeFile(bib, entry + '\n% externally edited');
		const draft = entry + '\n% editor draft';
		await source.fill(draft);
		await body.getByRole('button', { name: 'Save BibTeX' }).click();
		await expect(body.getByRole('alert')).toContainText('changed on disk');
		// The toolbar must not cover the drop target.
		await body.evaluate((element) => element.closest('article')!.scrollTo(0, 0));
		// Moving the block recreates its view. The draft must survive.
		await blocks.filter({ hasText: bib }).getByText('References').dragTo(authors);
		await expect(blocks.first()).toContainText(bib);
		await expect(source).toHaveValue(draft);
		await expect(blocks.first().getByRole('listitem')).toHaveText(/^\[1\]/);
		expect(await readFile(bib, 'utf8')).toBe(entry + '\n% externally edited');

		await page.getByRole('tab', { name: 'Files' }).click();
		await page
			.locator('aside')
			.getByRole('button', { name: bib, exact: true })
			.dragTo(blocks.last().getByText('References'));
		await expect(blocks.last()).toContainText(bib);
		await expect(blocks).toHaveCount(2);
		await expect(choice).toHaveCount(0);
		await page.keyboard.press('Control+z');
		await expect(blocks.last()).toContainText(existing);

		await expect(page.getByRole('status')).toHaveText('Saved');
		const document = JSON.parse(await readFile(path, 'utf8')) as {
			metadata: { authors: string[] };
			content: { content: { type: string; attrs?: { files: string[] } }[] };
		};
		expect(document.metadata.authors).toEqual(['Ada Lovelace', 'Alan Turing']);
		expect(
			document.content.content
				.filter((block) => block.type === 'bibliography')
				.map((block) => block.attrs?.files)
		).toEqual([[bib], [existing]]);
		page.once('dialog', (dialog) => dialog.accept());
		await page.getByLabel('Close ' + path).click();
		await expect(body).toHaveCount(0);
	} finally {
		for (const file of [path, bib, existing]) await rm(file, { force: true });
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
		await page.locator('aside').getByRole('button', { name: path }).click();
		await expect(body.locator('ol li')).toHaveCount(2);
		await expect(body.locator('blockquote')).toHaveCount(1);
		await expect(body.locator('th').first()).toHaveText(/Measurement/);
		await expect(body.locator('th').first()).toHaveText(/Longest/);
		await expect(body.getByLabel('Table caption')).toHaveValue('Lengths');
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

test('pastes academic nodes with fresh IDs and retargets the copied cross-reference', async ({
	page
}) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await page.goto('/');
		await createManuscript(page, path);
		const body = page.getByLabel('Manuscript body');
		await body.click();
		const paste = (html: string) =>
			body.evaluate((element, html) => {
				const clipboardData = new DataTransfer();
				clipboardData.setData('text/html', html);
				element.dispatchEvent(
					new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true })
				);
			}, html);
		await paste(
			'<h1 id="old">Methods</h1><p><span data-kind="crossReference" data-value="old">[old]</span></p>'
		);
		await expect(body.locator('h1')).toHaveText('Methods');
		await page.keyboard.press('Control+a');
		const copy = await body.evaluate((element) => {
			const clipboardData = new DataTransfer();
			element.dispatchEvent(
				new ClipboardEvent('copy', { clipboardData, bubbles: true, cancelable: true })
			);
			return clipboardData.getData('text/html');
		});
		expect(copy).toContain('data-pm-slice');
		await page.keyboard.press('Control+End');
		await page.keyboard.press('Enter');
		await paste(copy);
		await expect(body.locator('h1')).toHaveCount(2);
		await page.keyboard.press('Control+s');
		await expect(page.getByRole('status')).toHaveText('Saved');
		const saved = await readFile(path, 'utf8');
		const headings = [...saved.matchAll(/"id": "([^"]+)"/gu)].map((match) => match[1]);
		const refs = [...saved.matchAll(/"target": "([^"]+)"/gu)].map((match) => match[1]);
		expect(new Set(headings).size).toBe(2);
		expect(refs).toEqual(headings);
		await page.getByLabel('Close ' + path).click();
	} finally {
		await rm(path, { force: true });
	}
});

test('scrolls to search matches and moves figures into the margin', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	const image = path.replace('typdoc', 'svg');
	const figure = (id: string) => ({
		type: 'figure',
		attrs: { id, caption: id, panels: [{ src: image, width: 25, breakBefore: false }] }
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

test('keeps editing after an idle lease expires', async ({ page, baseURL }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await page.goto('/');
		const opened = page.waitForResponse(
			(response) =>
				response.url().endsWith('/api/document') &&
				(response.request().postDataJSON() as { action: string }).action === 'edit'
		);
		await createManuscript(page, path);
		const { token } = (await (await opened).json()) as { token: string };
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		await page.request.post('/api/document', {
			headers: { origin: baseURL! },
			data: { action: 'close', path, token }
		});
		await body.fill('Still editable');
		await expect.poll(() => readFile(path, 'utf8')).toContain('Still editable');
		await expect(page.getByRole('status')).toHaveText('Saved');
		await expect(body).toBeEditable();
	} finally {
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
				schemaVersion: 7,
				metadata: { authors: ['Ada', 'Grace'], language: 'en' },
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
			await expect(authors).toHaveValue('Ada\nGrace');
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
			attrs: { id: 'table', caption: '' },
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

test('highlights broken citations and cross-references until they are replaced', async ({
	page
}) => {
	const base = 'test-' + randomUUID();
	const path = base + '.typdoc';
	const bib = base + '.bib';
	const entry = (key: string) =>
		'@book{' + key + ', title={A Book}, author={Test, Al}, year={2020}}\n';
	const cite = (key: string) => ({
		type: 'citation',
		attrs: { key, form: 'parenthetical', supplement: '' }
	});
	const refer = (target: string) => ({ type: 'crossReference', attrs: { target } });
	const heading = (id: string, text: string) => ({
		type: 'heading',
		attrs: { id, level: 1 },
		content: [{ type: 'text', text }]
	});
	const manuscript = {
		schemaVersion: 7,
		metadata: { authors: [], language: 'en' },
		publication: { template: 'preprint', options: { fontSize: 10 } },
		content: {
			type: 'doc',
			content: [
				heading('one', 'First'),
				heading('two', 'Second'),
				{ type: 'paragraph', content: [cite('old'), cite('old'), cite('kept'), refer('two')] },
				{ type: 'bibliography', attrs: { files: [bib] } }
			]
		}
	};
	try {
		await writeFile(bib, entry('old') + entry('kept'));
		await writeFile(path, JSON.stringify(manuscript));
		await page.goto('/');
		await page.locator('aside').getByRole('button', { name: path }).click();
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		await expect(body.getByRole('listitem')).toHaveCount(2);
		const broken = body.locator('.broken-reference');
		await expect(broken).toHaveCount(0);

		// Another program renames the entry.
		await writeFile(bib, entry('new') + entry('kept'));
		await page.evaluate(() => window.dispatchEvent(new Event('focus')));
		await expect(broken).toHaveText(['[@old]', '[@old]']);
		await body.getByText('Second', { exact: true }).click({ clickCount: 3 });
		await page.keyboard.press('Backspace');
		await page.keyboard.press('Backspace');
		await expect(broken).toHaveCount(3);

		const pane = page.getByRole('complementary', { name: 'Right sidebar' });
		await pane.getByRole('tab', { name: 'References' }).click();
		const list = pane.getByRole('region', { name: 'Broken references' });
		await expect(list).toContainText('3 broken references');
		await list.getByRole('button').first().click();
		const citation = page.getByRole('group', { name: 'Citation', exact: true });
		await expect(citation).toContainText('no entry “old”');
		await citation.getByLabel('Replace everywhere with').selectOption('new');
		await expect(broken).toHaveCount(1);
		await expect(body.locator('[data-kind="citation"]')).toHaveText([
			'[@new]',
			'[@new]',
			'[@kept]'
		]);
		await expect(citation).not.toContainText('no entry');

		await list.getByRole('button').click();
		const reference = page.getByRole('group', { name: 'Cross-reference', exact: true });
		await reference.getByLabel('Replace everywhere with').selectOption('First');
		await expect(broken).toHaveCount(0);
		await expect(list).toHaveCount(0);
		await expect(body.locator('[data-kind="crossReference"]')).toHaveAttribute(
			'data-reference-title',
			'[First]'
		);

		// One undo brings back both citations that were replaced together.
		await page.keyboard.press('Control+z');
		await page.keyboard.press('Control+z');
		await expect(broken).toHaveCount(3);

		// A file that cannot be read says nothing about its keys.
		await rm(bib);
		await page.evaluate(() => window.dispatchEvent(new Event('focus')));
		await expect(broken).toHaveCount(1);
	} finally {
		for (const file of [path, bib]) await rm(file, { force: true });
	}
});
