import { expect, test } from './test.js';
import { randomUUID } from 'node:crypto';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { cite, createManuscript, manuscript, paragraph } from './manuscript.js';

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
		await expect(authors.locator('div')).toHaveText(['Ada Lovelace', 'Alan Turing']);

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
		// The page shows the authors instead of the key.
		await expect(cited).toHaveAttribute('data-authors', 'Test');
		await expect(cited.getByText('@newkey')).toBeHidden();
		await card.getByLabel('Page or section').fill('p. 12');
		await expect(cited).toHaveText('@newkey [p. 12]');
		await expect(cited).toHaveAttribute('data-authors', 'Test [p. 12]');
		await card.getByRole('button', { name: 'Parenthetical' }).click();
		await expect(cited).toHaveText('[@newkey, p. 12]');
		await expect(cited).not.toHaveAttribute('data-authors');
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
			metadata: { authors: { text: string }[][] };
			content: { content: { type: string; attrs?: { files: string[] } }[] };
		};
		expect(document.metadata.authors.map(([name]) => name.text)).toEqual([
			'Ada Lovelace',
			'Alan Turing'
		]);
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

test('shows a broken reference below the toolbar', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	const line = (i: number) => ({
		type: 'paragraph',
		content: [
			{ type: 'text', text: 'Line ' + i + ' ' },
			...(i === 30 ? [{ type: 'crossReference', attrs: { target: 'gone' } }] : [])
		]
	});
	const manuscript = {
		schemaVersion: 10,
		metadata: { authors: [], language: 'en' },
		publication: { template: 'preprint', options: { fontSize: 10 } },
		content: { type: 'doc', content: Array.from({ length: 60 }, (_, i) => line(i)) }
	};
	try {
		await writeFile(path, JSON.stringify(manuscript));
		await page.goto('/?open=' + path);
		const body = page.getByLabel('Manuscript body');
		await body.getByText('Line 0').click();
		await page.keyboard.press('Control+End');
		await page.getByRole('button', { name: '1 broken reference' }).click();
		const list = page.getByRole('region', { name: 'Broken references' });
		await list.getByRole('button').click();
		const reference = body.locator('.broken-reference');
		await expect(reference).toBeInViewport();
		const bar = (await page.getByRole('toolbar').first().boundingBox())!;
		await expect
			.poll(async () => (await reference.boundingBox())!.y)
			.toBeGreaterThan(bar.y + bar.height);
	} finally {
		await rm(path, { force: true });
	}
});

test('keeps references to a section that is cut and pasted', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	const words = (text: string) => ({ type: 'text', text });
	const heading = (id: string, text: string) => ({
		type: 'heading',
		attrs: { id, level: 1 },
		content: [words(text)]
	});
	const paragraph = (...content: object[]) => ({ type: 'paragraph', content });
	const manuscript = {
		schemaVersion: 10,
		metadata: { authors: [], language: 'en' },
		publication: { template: 'preprint', options: { fontSize: 10 } },
		content: {
			type: 'doc',
			content: [
				paragraph(words('See '), { type: 'crossReference', attrs: { target: 'two' } }),
				heading('one', 'First'),
				paragraph(words('Alpha')),
				heading('two', 'Second'),
				paragraph(words('Beta')),
				heading('three', 'Third'),
				paragraph(words('Gamma'))
			]
		}
	};
	try {
		await writeFile(path, JSON.stringify(manuscript));
		await page.goto('/?open=' + path);
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		const reference = body.locator('[data-kind="crossReference"]');
		const headings = body.locator('h1');
		await expect(reference).toHaveAttribute('data-reference-title', '[Second]');

		await body.getByText('Second', { exact: true }).click();
		await page.keyboard.press('Home');
		await page.keyboard.press('Shift+ArrowDown');
		await page.keyboard.press('Shift+End');
		await page.keyboard.press('Control+x');
		await expect(body.getByText('Beta')).toHaveCount(0);
		// The heading stays behind without its text.
		await expect(body.locator('.broken-reference')).toHaveCount(1);
		await expect(reference).toHaveAttribute('data-reference-title', '[Missing: Second]');
		await body.getByText('Gamma').click();
		await page.keyboard.press('End');
		await page.keyboard.press('Enter');
		await page.keyboard.press('Control+v');
		await expect(headings.last()).toHaveText('Second');
		await expect(reference).toHaveAttribute('data-reference-title', '[Second]');
		await expect(body.locator('.broken-reference')).toHaveCount(0);

		// A second copy is another section.
		await page.keyboard.press('Enter');
		await page.keyboard.press('Control+v');
		await expect(body.getByText('Second', { exact: true })).toHaveCount(2);
		await expect
			.poll(async () => (await readFile(path, 'utf8')).match(/"id": "two"/g)?.length)
			.toBe(1);

		// The name of a deleted section survives a reload, also if it went letter by letter.
		await page.reload();
		await expect(reference).toHaveAttribute('data-reference-title', '[Second]');
		await body.getByText('Second', { exact: true }).first().click();
		await page.keyboard.press('End');
		for (let i = 0; i < 6; i++) await page.keyboard.press('Backspace');
		await expect(reference).toHaveAttribute('data-reference-title', '[Missing: Second]');
		await expect.poll(() => readFile(path, 'utf8')).not.toMatch(/"id": "two"[^\]]*"Second"/);
		await page.keyboard.press('Control+s');
		await expect(page.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible();
		await page.reload();
		await expect(reference).toHaveAttribute('data-reference-title', '[Missing: Second]');
		await reference.click();
		await expect(page.getByRole('group', { name: 'Cross-reference', exact: true })).toContainText(
			'pointed to “Second”'
		);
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
		schemaVersion: 10,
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

		// The status bar tells about them, also while the sidebar is closed.
		const pane = page.getByRole('complementary', { name: 'Right sidebar' });
		await expect(pane.getByRole('tab', { name: 'References' })).toContainText('3');
		const toggle = page.getByRole('button', { name: 'Toggle right sidebar' });
		await expect(toggle).toHaveText('');
		await toggle.click();
		await expect(pane).toHaveCount(0);
		await expect(toggle).toHaveText('3');
		const warning = page.getByRole('contentinfo').getByRole('button', { name: /broken reference/ });
		await expect(warning).toHaveText('3 broken references');
		await warning.click();
		const list = pane.getByRole('region', { name: 'Broken references' });
		await expect(list).toBeVisible();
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
		await expect(warning).toHaveCount(0);
		await toggle.click();
		await expect(toggle).toHaveText('');
		await toggle.click();
		await body.getByText('First', { exact: true }).click();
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

test('keeps the Windows line endings of a BibTeX file', async ({ page }) => {
	const id = 'test-' + randomUUID();
	const [path, bib] = [id + '.typdoc', id + '.bib'];
	const entry = '@book{key,\r\n  title = {Title}\r\n}\r\n';
	const manuscript = {
		schemaVersion: 10,
		metadata: { authors: [], language: 'en' },
		publication: { template: 'preprint', options: {} },
		content: { type: 'doc', content: [{ type: 'bibliography', attrs: { files: [bib] } }] }
	};
	try {
		await writeFile(bib, entry);
		await writeFile(path, JSON.stringify(manuscript));
		await page.goto('/?open=' + path);
		const body = page.getByLabel('Manuscript body');
		await body.getByRole('button', { name: 'Edit ' + bib }).click();
		const source = body.getByLabel('BibTeX source of ' + bib);
		const save = body.getByRole('button', { name: 'Save BibTeX' });
		await expect(save).toBeDisabled();
		await source.press('Control+End');
		await source.pressSequentially('% note');
		await save.click();
		await expect(body.getByText('BibTeX saved')).toBeVisible();
		expect(await readFile(bib, 'utf8')).toBe(entry + '% note');
		await expect(save).toBeDisabled();
	} finally {
		for (const file of [path, bib]) await rm(file, { force: true });
	}
});

test('updates an open BibTeX editor when the file changes, but keeps unsaved edits', async ({
	page
}) => {
	const id = 'test-' + randomUUID();
	const [path, bib] = [id + '.typdoc', id + '.bib'];
	const entry = (title: string) => '@book{key, title={' + title + '}}\n';
	const manuscript = {
		schemaVersion: 10,
		metadata: { authors: [], language: 'en' },
		publication: { template: 'preprint', options: {} },
		content: { type: 'doc', content: [{ type: 'bibliography', attrs: { files: [bib] } }] }
	};
	const refocus = async () => {
		const opened = page.waitForResponse(
			(response) =>
				response.url().endsWith('/api/bibliography') &&
				(response.request().postDataJSON() as { action: string }).action === 'open'
		);
		await page.evaluate(() => window.dispatchEvent(new Event('focus')));
		await opened;
	};
	try {
		await writeFile(bib, entry('First'));
		await writeFile(path, JSON.stringify(manuscript));
		await page.goto('/?open=' + path);
		const body = page.getByLabel('Manuscript body');
		await body.getByRole('button', { name: 'Edit ' + bib }).click();
		const source = body.getByLabel('BibTeX source of ' + bib);
		await expect(source).toHaveValue(entry('First'));

		// The citation key stays the same, so only the text tells that the file changed.
		await writeFile(bib, entry('Second'));
		await refocus();
		await expect(source).toHaveValue(entry('Second'));
		const save = body.getByRole('button', { name: 'Save BibTeX' });
		await expect(save).toBeDisabled();

		// The refreshed revision allows saving.
		await source.fill(entry('Mine'));
		await save.click();
		await expect(body.getByText('BibTeX saved')).toBeVisible();
		expect(await readFile(bib, 'utf8')).toBe(entry('Mine'));

		await source.fill(entry('Draft'));
		await writeFile(bib, entry('Third'));
		await page.evaluate(() => window.dispatchEvent(new Event('focus')));
		await save.click();
		await expect(body.getByRole('alert')).toContainText('changed on disk');
		await expect(source).toHaveValue(entry('Draft'));
		expect(await readFile(bib, 'utf8')).toBe(entry('Third'));
	} finally {
		for (const file of [path, bib]) await rm(file, { force: true });
	}
});

test('numbers equations and refers to them from the page', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await page.goto('/');
		await createManuscript(page, path);
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		await body.click();
		await page.keyboard.press('ControlOrMeta+End');
		await page.keyboard.type('See ');
		await page.getByRole('tab', { name: 'Elements' }).click();
		for (const source of ['x = 1', 'y = 2']) {
			await page.getByRole('button', { name: 'Equation', exact: true }).click();
			await page.getByLabel('Typst math').fill(source);
		}
		const equations = body.locator('[data-kind="equation"]');
		const sources = () =>
			equations
				.locator('img')
				.evaluateAll((images) => images.map((image) => image.getAttribute('alt')));
		// Until an equation is drawn, its previous drawing stays.
		await expect.poll(sources).toEqual(['x = 1', 'y = 2']);
		const second = equations.nth(1);
		const number = () => second.evaluate((element) => getComputedStyle(element, '::after').content);
		await expect.poll(number).toBe('"(2)"');

		const text = body.getByText('See');
		await text.click();
		await page.keyboard.press('End');
		await second.hover();
		const button = second.getByRole('button', { name: 'Insert a reference to this equation' });
		// The button follows the number at the right.
		const [equation, arrow] = [(await second.boundingBox())!, (await button.boundingBox())!];
		expect(equation.x + equation.width - arrow.x).toBeLessThan(32);
		await button.click();
		const reference = body.locator('[data-reference-title]');
		await expect(reference).toHaveAttribute('data-reference-title', '[Equation 2]');
		await expect(text.locator('[data-reference-title]')).toHaveCount(1);

		// Dragging the button moves a reference, not the equation.
		await button.dragTo(text, { targetPosition: { x: 2, y: 8 } });
		await expect(reference).toHaveCount(2);
		await expect(reference.first()).toHaveAttribute('data-reference-title', '[Equation 2]');
		expect(await sources()).toEqual(['x = 1', 'y = 2']);
	} finally {
		await rm(path, { force: true });
	}
});

test('inserts citations and cross-references after @', async ({ page }) => {
	const base = 'test-' + randomUUID();
	const path = base + '.typdoc';
	const bib = base + '.bib';
	const words = (text: string) => ({ type: 'text', text });
	const manuscript = {
		schemaVersion: 10,
		metadata: { authors: [], language: 'en' },
		publication: { template: 'preprint', options: { fontSize: 10 } },
		content: {
			type: 'doc',
			content: [
				{ type: 'heading', attrs: { id: 'h', level: 1 }, content: [words('Methods')] },
				{ type: 'paragraph', content: [words('Body')] },
				{ type: 'figure', attrs: { id: 'f', panels: [], caption: [words('Seen')] } },
				{ type: 'bibliography', attrs: { files: [bib] } }
			]
		}
	};
	const entry = (key: string, author: string, title: string) =>
		`@book{${key}, title={${title}}, author={${author}}, year={2020}}\n`;
	try {
		await writeFile(
			bib,
			entry('name1', 'Lovelace, Ada', 'Engines') + entry('name2', 'Turing, Alan', 'Machines')
		);
		await writeFile(path, JSON.stringify(manuscript));
		await page.goto('/');
		await page.locator('aside').getByRole('button', { name: path }).click();
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		const menu = page.getByRole('listbox', { name: 'References' });
		const options = menu.getByRole('option');
		const line = body.locator('p').first();
		const items = line.locator('[data-kind="citation"], [data-kind="crossReference"]');
		await line.click();
		await page.keyboard.press('End');

		// The menu narrows down while the author types, and the keys choose an entry.
		await page.keyboard.type(' @');
		await expect(options).toHaveCount(4);
		await page.keyboard.type('na');
		await expect(options).toHaveText([/@name1.*Lovelace 2020 · Engines/, /@name2/]);
		await page.keyboard.press('ArrowDown');
		await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
		await page.keyboard.press('Enter');
		await expect(menu).toHaveCount(0);
		await expect(items).toHaveText(['[@name2]']);
		await expect(body.locator('p')).toHaveCount(1);
		await page.keyboard.type(' and @lovel');
		await options.click();
		await expect(body).toBeFocused();
		await page.keyboard.type(' in @figure1');
		await expect(options).toHaveCount(1);
		await page.keyboard.press('Enter');
		await expect(items).toHaveText(['[@name2]', '[@name1]', '[f]']);

		// Undo brings the text back without the menu.
		await page.keyboard.press('Control+z');
		await expect(line).toContainText('@figure1');
		await expect(menu).toHaveCount(0);
		await page.keyboard.press('Control+Shift+z');
		await expect(items).toHaveCount(3);

		// Escape keeps the @ as text, also while the author continues to type.
		await page.keyboard.type(' me @na');
		await expect(options).toHaveCount(2);
		await page.keyboard.press('Escape');
		await expect(menu).toHaveCount(0);
		await page.keyboard.type('m');
		await expect(line).toContainText('me @nam');
		await expect(menu).toHaveCount(0);
		await page.keyboard.press('Enter');
		await expect(body.locator('p')).toHaveCount(2);
		await expect(items).toHaveCount(3);
		// The next @ opens it again, but one in an address does not.
		await page.keyboard.type('ada@na');
		await expect(menu).toHaveCount(0);
		await page.keyboard.type(' @na');
		await expect(options).toHaveCount(2);
		// Moving away closes it.
		await page.keyboard.press('ArrowLeft');
		await expect(menu).toHaveCount(0);

		// It also opens in front of a word, which stays.
		await line.click();
		await page.keyboard.press('Home');
		await page.keyboard.type('@name1');
		await expect(options).toHaveCount(1);
		await page.keyboard.press('Enter');
		await expect(items).toHaveCount(4);
		await expect(line).toContainText('Body');

		// Captions have the same menu.
		const caption = body.getByLabel('Figure caption');
		await caption.click();
		await page.keyboard.press('End');
		await page.keyboard.type(' in @meth');
		await expect(options).toHaveText([/Methods/]);
		await page.keyboard.press('Enter');
		await expect(caption.locator('[data-kind="crossReference"]')).toHaveCount(1);
		await expect(caption).toBeFocused();
		await page.keyboard.type(' @na');
		await expect(options).toHaveCount(2);
		await page.keyboard.press('Escape');
		await expect(menu).toHaveCount(0);
		await expect(caption).toBeFocused();
		await page.keyboard.press('Control+s');
		await expect.poll(() => readFile(path, 'utf8')).toContain('"target": "h"');
	} finally {
		await rm(path, { force: true });
		await rm(bib, { force: true });
	}
});

test('lists the references of each block in the order they are cited', async ({ page }) => {
	const base = 'test-' + randomUUID();
	const path = base + '.typdoc';
	const bib = base + '.bib';
	const book = (key: string, name: string) =>
		'@book{' + key + ', title={' + name + '}, author={Ash, Ada}, year={2020}}\n';
	const references = { type: 'bibliography', attrs: { files: [bib] } };
	try {
		await writeFile(bib, book('one', 'Ponds') + book('two', 'Rivers') + book('three', 'Lakes'));
		await writeFile(
			path,
			manuscript([paragraph(cite('two'), cite('one')), references, paragraph(cite('three'))])
		);
		await page.goto('/?open=' + path);
		const entries = page.getByLabel('Manuscript body').getByRole('listitem');
		await expect(entries).toHaveText([/Rivers/, /Ponds/, /Lakes/]);
	} finally {
		await rm(path, { force: true });
		await rm(bib, { force: true });
	}
});
