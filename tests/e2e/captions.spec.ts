import { expect, test } from './test.js';
import { randomUUID } from 'node:crypto';
import { readFile, rm, writeFile } from 'node:fs/promises';

const words = (text: string) => ({ type: 'text', text });
const entry = (key: string, author: string) =>
	'@book{' + key + ', title={A Book}, author={' + author + '}, year={2020}}\n';

test('adds citations and cross-references to captions in every way', async ({ page }) => {
	const base = 'test-' + randomUUID();
	const path = base + '.typdoc';
	const bib = base + '.bib';
	const cell = {
		type: 'tableCell',
		attrs: { colspan: 1, rowspan: 1, colwidth: null },
		content: [{ type: 'paragraph', content: [words('Cell')] }]
	};
	const manuscript = {
		schemaVersion: 10,
		metadata: { authors: [], language: 'en' },
		publication: { template: 'preprint', options: { fontSize: 10 } },
		content: {
			type: 'doc',
			content: [
				{ type: 'heading', attrs: { id: 'h', level: 1 }, content: [words('Data')] },
				{ type: 'paragraph', content: [words('Body')] },
				{ type: 'equation', attrs: { id: 'e', source: 'x = 1' } },
				{
					type: 'table',
					attrs: { id: 't', caption: [words('From')] },
					content: [{ type: 'tableRow', content: [cell] }]
				},
				{ type: 'figure', attrs: { id: 'f', panels: [], caption: [words('Seen')] } },
				{ type: 'bibliography', attrs: { files: [bib] } }
			]
		}
	};
	try {
		await writeFile(bib, entry('ada', 'Lovelace, Ada') + entry('alan', 'Turing, Alan'));
		await writeFile(path, JSON.stringify(manuscript));
		await page.goto('/');
		await page.locator('aside').getByRole('button', { name: path }).click();
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		const pane = page.getByRole('complementary', { name: 'Right sidebar' });
		await pane.getByRole('tab', { name: 'References' }).click();
		const key = (name: string) => pane.getByRole('button', { name: '@' + name, exact: true });
		const items = (label: string) =>
			body.getByLabel(label).locator('[data-kind="citation"], [data-kind="crossReference"]');
		const table = body.getByLabel('Table caption');
		const figure = body.getByLabel('Figure caption');

		// A click on a source, which also adds the work to the references block.
		await table.click();
		await page.keyboard.press('End');
		await page.keyboard.type(' ');
		await key('ada').click();
		await expect(table).toBeFocused();
		await page.keyboard.type('!');
		await expect(items('Table caption')).toHaveText(['[@ada]']);
		await expect(table).toHaveText(/^From \[@ada\].?!$/u);
		await expect(body.getByRole('listitem')).toHaveCount(1);
		await expect(pane.getByRole('button', { name: 'Show where @ada is cited' })).toHaveText('1×');

		// The card of the citation.
		await items('Table caption').click();
		const card = page.getByRole('group', { name: 'Citation', exact: true });
		await card.getByRole('button', { name: 'Prose' }).click();
		await card.getByLabel('Page or section').fill('p. 2');
		await expect(items('Table caption')).toHaveAttribute('data-authors', 'Lovelace [p. 2]');
		await card.getByLabel('Page or section').press('Enter');
		await expect(table).toBeFocused();

		// Dragging a source and the buttons of a section and an equation.
		const cursor = body.page().locator('.drop-cursor').filter({ visible: true });
		const start = (await figure.locator('div').first().boundingBox())!;
		await key('alan').hover();
		await page.mouse.down();
		await page.mouse.move(start.x + 200, start.y - 60, { steps: 4 });
		// The first move only enters the caption.
		await page.mouse.move(start.x + 20, start.y + start.height / 2, { steps: 4 });
		await page.mouse.move(start.x + 1, start.y + start.height / 2, { steps: 2 });
		// A line shows the place in the caption.
		await expect(cursor).toHaveCount(1);
		await expect(cursor).toHaveClass(/in-field/);
		const line = (await cursor.boundingBox())!;
		expect(Math.abs(line.x - start.x)).toBeLessThan(3);
		expect(Math.abs(line.y - start.y)).toBeLessThan(6);
		await page.mouse.up();
		await expect(cursor).toHaveCount(0);
		await expect(figure).toHaveText(/^\[@alan\].?Seen$/u);
		await expect(items('Figure caption')).toHaveText(['[@alan]']);
		await body.locator('h1').hover();
		await body
			.getByRole('button', { name: 'Insert a reference to this section' })
			.dragTo(table, { targetPosition: { x: 5, y: 8 } });
		await expect(items('Table caption').first()).toHaveAttribute('data-reference-title', '[Data]');
		await expect(body.locator('.takes-drop')).toHaveCount(0);

		// Clicks on the arrows, beside an equation and in the outline.
		const equation = body.locator('[data-kind="equation"]');
		await figure.click();
		await page.keyboard.press('End');
		await equation.hover();
		await equation.getByRole('button', { name: 'Insert a reference to this equation' }).click();
		await expect(items('Figure caption')).toHaveCount(2);
		await page.getByRole('tab', { name: 'Outline' }).click();
		await page.getByRole('button', { name: 'Insert reference to Table 1' }).click();
		await expect(items('Figure caption')).toHaveCount(3);
		await expect(items('Figure caption').nth(2)).toHaveAttribute(
			'data-reference-title',
			'[Table 1]'
		);

		// After a click on the text, they go there again.
		const text = body.getByText('Body');
		await text.click();
		await key('ada').click();
		await expect(text.locator('[data-kind="citation"]')).toHaveCount(1);
		await equation.hover();
		await equation.getByRole('button', { name: 'Insert a reference to this equation' }).click();
		await expect(text.locator('[data-kind="crossReference"]')).toHaveCount(1);
		await expect(items('Figure caption')).toHaveCount(3);

		// Copying from one caption to another.
		await table.click();
		await page.keyboard.press('ControlOrMeta+a');
		await page.keyboard.press('ControlOrMeta+c');
		await figure.click();
		await page.keyboard.press('ControlOrMeta+a');
		await page.keyboard.press('ControlOrMeta+v');
		await expect(items('Figure caption')).toHaveCount(2);
		await expect(items('Figure caption').last()).toHaveAttribute('data-authors', 'Lovelace [p. 2]');
		await page.keyboard.press('ControlOrMeta+z');
		await expect(items('Figure caption')).toHaveCount(3);

		await page.keyboard.press('ControlOrMeta+s');
		await expect(page.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible();
		const saved = await readFile(path, 'utf8');
		await page.reload();
		await expect(items('Table caption').last()).toHaveAttribute('data-authors', 'Lovelace [p. 2]');
		await expect(items('Figure caption')).toHaveCount(3);
		expect(await readFile(path, 'utf8')).toBe(saved);
	} finally {
		await rm(path, { force: true });
		await rm(bib, { force: true });
	}
});

test('repairs a broken citation in a caption', async ({ page }) => {
	const base = 'test-' + randomUUID();
	const path = base + '.typdoc';
	const bib = base + '.bib';
	const cite = (key: string) => ({
		type: 'citation',
		attrs: { key, form: 'parenthetical', supplement: '' }
	});
	const caption = [words('By '), cite('gone'), words(' and '), cite('ada')];
	const manuscript = {
		schemaVersion: 10,
		metadata: { authors: [], language: 'en' },
		publication: { template: 'preprint', options: { fontSize: 10 } },
		content: {
			type: 'doc',
			content: [
				{ type: 'paragraph', content: [cite('gone')] },
				{ type: 'figure', attrs: { id: 'f', panels: [], caption } },
				{ type: 'bibliography', attrs: { files: [bib] } }
			]
		}
	};
	try {
		await writeFile(bib, entry('ada', 'Lovelace, Ada'));
		await writeFile(path, JSON.stringify(manuscript));
		await page.goto('/');
		await page.locator('aside').getByRole('button', { name: path }).click();
		const broken = page.getByLabel('Manuscript body').locator('.broken-reference');
		await expect(broken).toHaveText(['[@gone]', '[@gone]']);
		const warning = page.getByRole('contentinfo').getByRole('button', { name: /broken reference/ });
		await expect(warning).toHaveText('2 broken references');
		await broken.last().click();
		const card = page.getByRole('group', { name: 'Citation', exact: true });
		await expect(card).toContainText('no entry “gone”');
		await card.getByLabel('Replace everywhere with').selectOption('ada');
		await expect(broken).toHaveCount(0);
		await expect(warning).toHaveCount(0);
	} finally {
		await rm(path, { force: true });
		await rm(bib, { force: true });
	}
});
