import { expect, test, type Page } from './test.js';
import { randomUUID } from 'node:crypto';
import { rm, writeFile } from 'node:fs/promises';
import { createManuscript } from './manuscript.js';

// Writes sections that are longer than the pane, apart from the last two. All but the first have the
// given level.
async function writeSections(page: Page, path: string, level = 1) {
	await page.goto('/');
	await createManuscript(page, path);
	const body = page.getByLabel('Manuscript body');
	await expect(body).toBeEditable();
	await body.click();
	await page.keyboard.press('ControlOrMeta+End');
	const long = '<p>Text</p>'.repeat(30);
	const html =
		`<h1>One</h1>${long}` +
		['Two', 'Three'].map((name) => `<h${level}>${name}</h${level}>${long}`).join('') +
		['Four', 'Five'].map((name) => `<h${level}>${name}</h${level}><p>Text</p>`).join('');
	await body.evaluate((element, html) => {
		const data = new DataTransfer();
		data.setData('text/html', html);
		element.dispatchEvent(
			new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })
		);
	}, html);
	await expect(body.getByRole('heading', { name: 'Five' })).toBeAttached();
	return body;
}

// Scrolls a heading to a distance from the middle of the visible page.
const scrollTo = (page: Page, name: string, distance = -20) =>
	page
		.getByLabel('Manuscript body')
		.getByRole('heading', { name })
		.evaluate((heading, distance) => {
			const pane = heading.closest('article')!;
			const top = pane.querySelector('.top')!.getBoundingClientRect().bottom;
			const middle = (top + pane.getBoundingClientRect().bottom) / 2;
			pane.scrollTop += heading.getBoundingClientRect().top - middle - distance;
		}, distance);

const sectionInMiddle = (page: Page) =>
	page.getByLabel('Manuscript body').evaluate((body) => {
		const pane = body.closest('article')!;
		const top = pane.querySelector('.top')!.getBoundingClientRect().bottom;
		const middle = (top + pane.getBoundingClientRect().bottom) / 2;
		const above = [...body.querySelectorAll('h1, h2')].filter(
			(heading) => heading.getBoundingClientRect().top <= middle
		);
		return above.at(-1)!.textContent;
	});

test('highlights the section in view in the outline', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		const body = await writeSections(page, path);
		await page.getByRole('tab', { name: 'Outline' }).click();
		const current = page.getByRole('tabpanel', { name: 'Outline' }).locator('[aria-current]');
		await scrollTo(page, 'Two');
		await expect(current).toHaveText('Two');
		await scrollTo(page, 'Three');
		await expect(current).toHaveText('Three');
		await scrollTo(page, 'Three', 20);
		await expect(current).toHaveText('Two');

		// A jump brings the section to the top.
		await page.getByRole('button', { name: 'Three', exact: true }).click();
		await expect(current).toHaveText('Three');
		await expect(body).toBeFocused();
		const distance = await body
			.getByRole('heading', { name: 'Three' })
			.evaluate(
				(heading) =>
					heading.getBoundingClientRect().top -
					heading.closest('article')!.querySelector('.top')!.getBoundingClientRect().bottom
			);
		expect(Math.abs(distance - 16)).toBeLessThan(2);
		// The highlight follows the middle of the page after a jump, too.
		await scrollTo(page, 'Two');
		await page.getByRole('button', { name: 'Four', exact: true }).click();
		await expect(body.getByRole('heading', { name: 'Four' })).toBeInViewport();
		await expect(current).toHaveText(await sectionInMiddle(page));
		await expect(current).not.toHaveText('Four');
		await page.keyboard.type('Now ');
		await expect(body.getByRole('heading', { name: 'Now Four' })).toBeVisible();
	} finally {
		await rm(path, { force: true });
	}
});

test('shows an outline beside the page', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		const body = await writeSections(page, path);
		const outline = page.getByRole('navigation', { name: 'Page outline' });
		await expect(outline).toHaveCount(0);
		await page.getByRole('tab', { name: 'Document' }).click();
		await page.getByLabel('Show the outline beside the page').check();
		const lines = outline.getByRole('button', { name: 'Show page outline' });
		await expect(lines.locator('span')).toHaveCount(5);
		await scrollTo(page, 'Two');
		await expect(lines.locator('span').nth(1)).toHaveClass(/current/);

		// The card opens over the lines, which a hover by Playwright would take for an obstacle.
		const box = (await lines.boundingBox())!;
		await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
		await expect(outline.locator('[aria-current]')).toHaveText('Two');
		// The current section stays in the middle, and the card ends where the list does.
		const card = outline.locator('.card');
		const offset = () =>
			outline.locator('.frame').evaluate((element) => {
				const middle = (box: DOMRect) => box.top + box.height / 2;
				const entry = element.querySelector('[aria-current]')!;
				return Math.abs(
					middle(entry.getBoundingClientRect()) - middle(element.getBoundingClientRect())
				);
			});
		await expect.poll(offset).toBeLessThan(2);
		await expect(outline.getByRole('button', { name: 'Five' })).toBeInViewport({ ratio: 1 });
		await scrollTo(page, 'One');
		await expect(outline.locator('[aria-current]')).toHaveText('One');
		await expect.poll(offset).toBeLessThan(2);
		const edge = (await card.boundingBox())!;
		const first = (await outline.getByRole('button', { name: 'One' }).boundingBox())!;
		const last = (await outline.getByRole('button', { name: 'Five' }).boundingBox())!;
		expect(first.y - edge.y).toBeCloseTo(6, 0);
		expect(edge.y + edge.height - last.y - last.height).toBeCloseTo(6, 0);
		await expect(outline.getByRole('button', { name: 'Five' })).toBeInViewport({ ratio: 1 });
		await scrollTo(page, 'Two');
		await expect(outline.locator('[aria-current]')).toHaveText('Two');
		// The wheel scrolls the page, also where the card is too small for all sections.
		await page.mouse.move(600, 100);
		await expect(lines).toHaveAttribute('aria-expanded', 'false');
		await page.setViewportSize({ width: 1280, height: 320 });
		const small = (await lines.boundingBox())!;
		await page.mouse.move(small.x + small.width / 2, small.y + small.height / 2);
		const hidden = () => card.evaluate((element) => element.scrollHeight - element.clientHeight);
		await expect.poll(hidden).toBeGreaterThan(10);
		const pane = page.locator('article');
		const before = await pane.evaluate((element) => element.scrollTop);
		await page.mouse.wheel(0, 300);
		await expect.poll(() => pane.evaluate((element) => element.scrollTop)).toBe(before + 300);
		await page.mouse.wheel(0, 10000);
		await expect(outline.locator('[aria-current]')).toHaveText('Five');
		await expect(outline.locator('[aria-current]')).toBeInViewport({ ratio: 1 });
		await expect.poll(offset).toBeLessThan(2);
		await page.setViewportSize({ width: 1280, height: 720 });
		await page.mouse.move(600, 100);
		await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
		await outline.getByRole('button', { name: 'Three' }).click();
		await expect(body.getByRole('heading', { name: 'Three' })).toBeInViewport();
		await expect(lines.locator('span').nth(2)).toHaveClass(/current/);
		// The card stays open under the pointer.
		await expect(body).toBeFocused();
		await expect(lines).toHaveAttribute('aria-expanded', 'true');
		await outline.getByRole('button', { name: 'Two' }).click();
		await expect(outline.locator('[aria-current]')).toHaveText('Two');
		await page.mouse.move(600, 100);
		await expect(lines).toHaveAttribute('aria-expanded', 'false');

		await lines.focus();
		await page.keyboard.press('Enter');
		await expect(outline.getByRole('button', { name: 'One' })).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(lines).toHaveAttribute('aria-expanded', 'false');
		await expect(lines).toBeFocused();

		await page.reload();
		await expect(lines).toBeVisible();
		await page.setViewportSize({ width: 600, height: 700 });
		await expect(outline).toHaveCount(0);
	} finally {
		await rm(path, { force: true });
	}
});

test('highlights a collapsed section instead of those hidden in it', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		const body = await writeSections(page, path, 2);
		await page.getByRole('tab', { name: 'Outline' }).click();
		const current = page.getByRole('tabpanel', { name: 'Outline' }).locator('[aria-current]');
		await scrollTo(page, 'Two');
		await expect(current).toHaveText('Two');
		// Sections Two to Five belong to the first one.
		await scrollTo(page, 'One');
		await body.getByRole('heading', { name: 'One' }).hover();
		await body.locator('.fold-mark:has(+ h1) .fold-arrow').click();
		await expect(body.getByRole('heading', { name: 'Two' })).toBeHidden();
		await expect(current).toHaveText('One');
	} finally {
		await rm(path, { force: true });
	}
});

test('limits the outline to the chosen levels of headings', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	const text = (text: string) => [{ type: 'text', text }];
	const heading = (level: number) => ({
		type: 'heading',
		attrs: { id: 'level-' + level, level },
		content: text('Level ' + level)
	});
	const manuscript = {
		schemaVersion: 10,
		metadata: { authors: [], language: 'en' },
		publication: { template: 'default', options: { fontSize: 11 } },
		content: {
			type: 'doc',
			content: [
				...[1, 2, 3, 4].map(heading),
				{ type: 'figure', attrs: { id: 'figure', panels: [], caption: text('Caption') } },
				...Array.from({ length: 40 }, () => ({ type: 'paragraph', content: text('Text') }))
			]
		}
	};
	try {
		await writeFile(path, JSON.stringify(manuscript));
		await page.goto('/?open=' + path);
		const entries = page.locator('.outline-target');
		const lines = page.getByRole('button', { name: 'Show page outline' }).locator('span');
		const depth = page.getByLabel('Show in the outline');
		await page.getByRole('tab', { name: 'Outline' }).click();
		await expect(entries).toHaveCount(5);
		await page.getByRole('tab', { name: 'Document' }).click();
		await page.getByLabel('Show the outline beside the page').check();
		await expect(lines).toHaveCount(4);
		for (const level of [3, 2, 1]) {
			await depth.selectOption(String(level));
			await expect(entries).toHaveCount(level);
			await expect(lines).toHaveCount(level);
		}
		// The text under a heading that is left out belongs to the section around it.
		await scrollTo(page, 'Level 4');
		await expect(page.locator('.outline-target[aria-current]')).toHaveText('Level 1');

		await page.reload();
		await expect(lines).toHaveCount(1);
		await page.getByRole('tab', { name: 'Document' }).click();
		await expect(depth).toHaveValue('1');
		await depth.selectOption('all');
		await expect(lines).toHaveCount(4);
	} finally {
		await rm(path, { force: true });
	}
});

test('shows the buttons of an outline entry only under the pointer', async ({ page }) => {
	await page.goto('/?open=example/example.typdoc');
	await page.getByRole('tab', { name: 'Outline' }).click();
	const button = page.getByRole('button', { name: 'Insert reference to Introduction' });
	await expect(button).toHaveCSS('opacity', '0');
	await page.getByRole('button', { name: 'Introduction', exact: true }).hover();
	await expect(button).toHaveCSS('opacity', '1');
	await page.mouse.move(700, 400);
	await expect(button).toHaveCSS('opacity', '0');
	// So does the number of its uses, which stays while they are listed.
	const count = page.getByRole('button', { name: 'Show where Figure 1 is cited' });
	await expect(count).toHaveCSS('opacity', '0');
	await page.getByRole('button', { name: /^Figure 1 This/ }).hover();
	await expect(count).toHaveCSS('opacity', '1');
	await count.click();
	await page.mouse.move(700, 400);
	await expect(page.getByRole('list', { name: 'Places that cite Figure 1' })).toBeVisible();
	await expect(count).toHaveCSS('opacity', '1');
	// The keyboard reaches it after its entry.
	await page.getByRole('button', { name: 'Introduction', exact: true }).focus();
	await page.keyboard.press('Tab');
	await expect(button).toBeFocused();
	await expect(button).toHaveCSS('opacity', '1');
});

test('shortens long entries in the outline', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	const long = 'A long text that would fill many lines of the outline '.repeat(5).trim();
	const text = [{ type: 'text', text: long }];
	const manuscript = {
		schemaVersion: 10,
		metadata: { authors: [], language: 'en' },
		publication: { template: 'default', options: { fontSize: 11 } },
		content: {
			type: 'doc',
			content: [
				{ type: 'heading', attrs: { id: 'long', level: 1 }, content: text },
				{ type: 'paragraph', content: text },
				{ type: 'figure', attrs: { id: 'figure', panels: [], caption: text } }
			]
		}
	};
	try {
		await writeFile(path, JSON.stringify(manuscript));
		await page.goto('/?open=' + path);
		await page.getByRole('tab', { name: 'Outline' }).click();
		const entries = page.getByRole('tabpanel', { name: 'Outline' }).locator('.outline-target');
		await expect(entries).toHaveCount(2);
		const lines = (index: number) =>
			entries
				.nth(index)
				.locator('.outline-text')
				.evaluate((e) => Math.round(e.clientHeight / parseFloat(getComputedStyle(e).lineHeight)));
		await expect.poll(() => lines(0)).toBe(2);
		await expect.poll(() => lines(1)).toBe(1);
		// The whole text is shown when the pointer rests on the entry.
		for (const index of [0, 1])
			await expect(entries.nth(index)).toHaveAttribute('title', new RegExp(long + '$', 'u'));

		// The outline beside the page shortens them, too.
		await page.getByRole('tab', { name: 'Document' }).click();
		await page.getByLabel('Show the outline beside the page').check();
		await page.getByRole('button', { name: 'Show page outline' }).focus();
		await page.keyboard.press('Enter');
		const title = page.getByRole('navigation', { name: 'Page outline' }).locator('.title');
		await expect
			.poll(() =>
				title.evaluate((e) =>
					Math.round(e.clientHeight / parseFloat(getComputedStyle(e).lineHeight))
				)
			)
			.toBe(2);
	} finally {
		await rm(path, { force: true });
	}
});
