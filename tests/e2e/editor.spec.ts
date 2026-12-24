import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { readFile, rm, writeFile } from 'node:fs/promises';

test('writes, saves and reopens a manuscript', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await page.goto('/');
		await page.locator('nav').getByLabel('New manuscript').click();
		await page.getByLabel('Filename').fill(path);
		await page.getByRole('button', { name: 'Create', exact: true }).click();
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeVisible();
		await page.getByLabel('Manuscript title').fill('Light & λ');
		await body.click();
		await page.keyboard.type('Introduction');
		await page.getByLabel('Block style').selectOption('1');
		await page.getByRole('button', { name: 'Introduction', exact: true }).click();
		await page.getByRole('button', { name: 'Save', exact: true }).click();
		await expect(page.getByRole('status')).toHaveText('Saved');
		await page.getByLabel('Close ' + path).click();
		await page.locator('aside').getByRole('button', { name: path }).click();
		await expect(body.locator('h1')).toHaveText('Introduction');
		await page.getByRole('button', { name: 'Preview', exact: true }).click();
		await expect(page.getByTitle('PDF preview')).toBeVisible();
		await page.getByLabel('Template').selectOption('preprint');
		for (const label of ['Download PDF', 'Typst', 'HTML']) {
			const waiting = page.waitForEvent('download', { timeout: 8000 });
			await page.getByRole('button', { name: label, exact: true }).click();
			const file = await waiting;
			expect(await file.failure()).toBeNull();
			const bytes = await readFile(await file.path());
			if (label === 'Download PDF') expect(bytes.toString('ascii', 0, 4)).toBe('%PDF');
			else expect(bytes.toString()).toContain('Introduction');
		}
		await page.getByRole('button', { name: 'Write', exact: true }).click();
		await expect(page.getByLabel('Manuscript title')).toHaveValue('Light & λ');
		await page.getByLabel('Close ' + path).click();
		await expect(body).toHaveCount(0);
	} finally {
		await rm(path, { force: true });
	}
});

test('autosaves and fences the prior writer after takeover', async ({ page, context }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	const second = await context.newPage();
	try {
		await page.goto('/');
		await page.locator('nav').getByLabel('New manuscript').click();
		await page.getByLabel('Filename').fill(path);
		await page.getByRole('button', { name: 'Create', exact: true }).click();
		await page.getByLabel('Manuscript title').fill('Saved via debounce');
		await expect(page.getByRole('status')).toHaveText('Saved');
		await second.goto('/');
		await second.locator('aside').getByRole('button', { name: path }).click();
		await expect(second.getByLabel('Manuscript title')).toHaveValue('Saved via debounce');
		await second.getByText('Take control').click();
		await expect(second.getByRole('status')).toHaveText('Saved');
		await page.getByLabel('Manuscript title').fill('Recovered title');
		await expect(page.getByText('Download unsaved copy')).toBeVisible();
		await second.getByLabel('Close ' + path).click();
		await second.locator('aside').getByRole('button', { name: path }).click();
		await expect(second.getByText('Restore draft')).toBeVisible();
		await second.getByText('Restore draft').click();
		await expect(second.getByLabel('Manuscript title')).toHaveValue('Recovered title');
		await second.getByLabel('Close ' + path).click();
		await expect(second.getByLabel('Manuscript title')).toHaveCount(0);
	} finally {
		await second.close();
		await rm(path, { force: true });
	}
});

test('inserts a rendered equation, reopens it and typesets the result', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await page.goto('/');
		await page.locator('nav').getByLabel('New manuscript').click();
		await page.getByLabel('Filename').fill(path);
		await page.getByRole('button', { name: 'Create', exact: true }).click();
		await page.getByLabel('Manuscript body').click();
		await page.getByRole('tab', { name: 'Elements' }).click();
		await page.getByRole('button', { name: 'Equation', exact: true }).click();
		await page.getByLabel('Typst math').fill('x^2 + y^2');
		await expect(page.getByAltText('x^2 + y^2')).toBeVisible();
		await page.getByLabel('Close ' + path).click();
		await page.getByRole('tab', { name: 'Files' }).click();
		await page.locator('aside').getByRole('button', { name: path }).click();
		await expect(page.getByAltText('x^2 + y^2')).toBeVisible();
		await page.getByRole('button', { name: 'Preview', exact: true }).click();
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
		await page.locator('nav').getByLabel('New manuscript').click();
		await page.getByLabel('Filename').fill(path);
		await page.getByRole('button', { name: 'Create', exact: true }).click();
		const body = page.getByLabel('Manuscript body');
		await file.dragTo(body);
		const figure = body.locator('figure');
		await expect(figure).toBeVisible();
		await file.dragTo(figure);
		await expect(figure.locator('img')).toHaveCount(2);
		await page.getByText('↵ New row').click();
		await expect(figure.locator('.panels')).toHaveCount(2);
		await page.getByLabel('Figure caption').fill('Optics');
		await page.locator('aside').getByRole('button', { name: bib }).dragTo(body);
		await page.getByRole('tab', { name: 'References' }).click();
		await page.getByRole('button', { name: 'testkey' }).click();
		await expect(body.getByText('[testkey]')).toBeVisible();
		await page.getByRole('tab', { name: 'Outline' }).click();
		await page.getByRole('button', { name: 'Insert reference to Optics' }).click();
		await expect(body.locator('[data-reference-title="[Optics]"]')).toBeVisible();
		await body.press('End');
		await body.press('Enter');
		await page.keyboard.type('Methods');
		await page.getByLabel('Block style').selectOption('1');
		await body.press('End');
		await body.press('Enter');
		await page.getByRole('button', { name: 'Insert reference to Methods' }).click();
		await expect(body.locator('[data-reference-title="[Methods]"]')).toBeVisible();
		await page.getByRole('tab', { name: 'References' }).click();
		const placement = page.getByRole('button', { name: 'Place bibliography' });
		await placement.click();
		await expect(body.locator('[data-kind="bibliography"]')).toHaveCount(1);
		await placement.dragTo(body.locator('h1'));
		await expect(body.locator('[data-kind="bibliography"]')).toHaveCount(1);
		await expect(figure).toBeVisible();
		await expect(page.getByRole('status')).toHaveText('Saved');
		await page.getByText('Preview', { exact: true }).click();
		await expect(page.getByTitle('PDF preview')).toBeVisible();
		await page.getByText('Split right').click();
		await expect(page.getByLabel('Right pane').getByText('Read-only')).toBeVisible();
		await page.getByText('Close split').click();
		await page.getByLabel('Close ' + path).click();
		await expect(body).toHaveCount(0);
	} finally {
		for (const f of [path, image, bib]) await rm(f, { force: true });
	}
});

test('selects and edits a BibTeX file, refreshes citation keys and preserves conflicting edits', async ({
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
		await page.locator('nav').getByLabel('New manuscript').click();
		await page.getByLabel('Filename').fill(path);
		await page.getByRole('button', { name: 'Create', exact: true }).click();
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		await page.getByRole('button', { name: 'Document settings' }).click();
		const settings = page.getByRole('region', { name: 'Document settings' });
		await settings.getByRole('button', { name: 'Browse workspace' }).click();
		await settings.getByRole('button', { name: existing, exact: true }).click();
		const source = page.getByLabel('BibTeX source');
		await expect(source).toHaveValue('@book{existingkey, title={Existing}}');
		await page.getByRole('tab', { name: 'References' }).click();
		await expect(page.getByRole('button', { name: 'existingkey' })).toBeVisible();
		await page.getByLabel('BibTeX file').fill(bib);
		await page.getByRole('button', { name: 'Use or create file' }).click();
		await expect(source).toHaveValue('');
		await expect.poll(() => readFile(bib, 'utf8')).toBe('');
		await source.fill(entry);
		await source.press('Control+s');
		const citation = page.getByRole('button', { name: 'newkey' });
		await expect(citation).toBeVisible();
		await expect(page.getByRole('button', { name: 'existingkey' })).toHaveCount(0);
		await page.getByRole('button', { name: 'Document settings' }).click();
		await citation.dragTo(body);
		await expect(body.getByText('[newkey]')).toBeVisible();
		await page.getByRole('button', { name: 'Document settings' }).click();
		await writeFile(bib, entry + '\n% externally edited');
		const draft = entry + '\n% editor draft';
		await source.fill(draft);
		await page.getByRole('button', { name: 'Save BibTeX' }).click();
		await expect(page.getByRole('alert')).toContainText('changed on disk');
		await expect(source).toHaveValue(draft);
		expect(await readFile(bib, 'utf8')).toBe(entry + '\n% externally edited');
		await expect(page.getByRole('status')).toHaveText('Saved');
		const document = JSON.parse(await readFile(path, 'utf8')) as { bibliographies: string[] };
		expect(document.bibliographies).toEqual([bib]);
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
		await page.locator('nav').getByLabel('New manuscript').click();
		await page.getByLabel('Filename').fill(path);
		await page.getByRole('button', { name: 'Create', exact: true }).click();
		const body = page.getByLabel('Manuscript body');
		await body.click();
		await page.keyboard.type('Sample sample');
		await page.keyboard.press('Control+f');
		await page.getByLabel('Find text').fill('sample');
		await page.getByLabel('Replacement text').fill('result');
		await page.getByRole('button', { name: 'Replace all' }).click();
		await expect(body).toHaveText('Sample result');
		await page.getByRole('button', { name: 'Close find' }).click();
		await page.getByRole('button', { name: 'Bulleted list' }).click();
		await expect(body.locator('ul li')).toHaveText('Sample result');
		await page.getByRole('button', { name: 'Numbered list' }).click();
		await expect(body.locator('ol li')).toHaveText('Sample result');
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
		await expect(body.locator('tr')).toHaveCount(3);
		await expect(body.locator('tr').first().locator('th')).toHaveCount(3);
		await page.getByRole('button', { name: 'Save', exact: true }).click();
		await expect(page.getByRole('status')).toHaveText('Saved');
		await page.getByLabel('Close ' + path).click();
		await page.locator('aside').getByRole('button', { name: path }).click();
		await expect(body.locator('ol li')).toHaveCount(2);
		await expect(body.locator('blockquote')).toHaveCount(1);
		await expect(body.locator('th').first()).toHaveText('Measurement');
		await page.getByRole('button', { name: 'Preview', exact: true }).click();
		await expect(page.getByTitle('PDF preview')).toBeVisible();
		const waiting = page.waitForEvent('download');
		await page.getByRole('button', { name: 'HTML', exact: true }).click();
		const file = await waiting;
		expect(await readFile(await file.path(), 'utf8')).toContain('Measurement');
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
		await page.locator('nav').getByLabel('New manuscript').click();
		await page.getByLabel('Filename').fill(path);
		await page.getByRole('button', { name: 'Create', exact: true }).click();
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
		await page.getByRole('button', { name: 'Save', exact: true }).click();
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
