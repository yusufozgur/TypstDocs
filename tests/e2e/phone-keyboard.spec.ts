import { randomUUID } from 'node:crypto';
import { rm, writeFile } from 'node:fs/promises';
import { devices } from '@playwright/test';
import { expect, test, type Page } from './test.js';

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const { defaultBrowserType, ...phone } = devices['Pixel 7'];
test.use(phone);

// Types as the keyboards of phones do: they replace the word before the cursor with a longer one.
async function openKeyboard(page: Page) {
	const client = await page.context().newCDPSession(page);
	const paragraph = page.getByLabel('Manuscript body').locator('p').last();
	return {
		paragraph,
		italic: page.getByRole('button', { name: 'Italic', exact: true }),
		commit: (text: string) => client.send('Input.insertText', { text }),
		// The first text of a composition replaces the text between two offsets in the paragraph.
		compose: async (text: string, replaced?: [number, number]) => {
			const start = await paragraph.evaluate((element) => {
				// The browser counts from the start of the editable element.
				const root = element.closest('[contenteditable="true"]') as HTMLElement;
				return root.innerText.lastIndexOf((element as HTMLElement).innerText);
			});
			await client.send('Input.imeSetComposition', {
				text,
				selectionStart: text.length,
				selectionEnd: text.length,
				...(replaced && {
					replacementStart: start + replaced[0],
					replacementEnd: start + replaced[1]
				})
			});
		}
	};
}

// The buttons that a mouse shows on a folder are in a menu.
async function createOnPhone(page: Page, path: string) {
	await page.goto('/');
	await page.getByRole('button', { name: 'Toggle left sidebar' }).click();
	await page
		.locator('button[data-path="."]')
		.locator('..')
		.getByRole('button', { name: /^Actions for / })
		.click();
	await page.getByRole('button', { name: 'New manuscript', exact: true }).click();
	await page.getByLabel('Manuscript filename').fill(path);
	await page.getByLabel('Manuscript filename').press('Enter');
	await expect(page.getByLabel('Close ' + path)).toBeVisible();
	await expect(page.getByLabel('Manuscript body')).toBeEditable();
	await page.keyboard.press('Escape');
}

for (const [on, off] of [
	['off', 'on'],
	['on', 'off']
])
	test('turns italic ' + on + ' after a word that the keyboard then replaces', async ({ page }) => {
		const path = 'test-' + randomUUID() + '.typdoc';
		try {
			await createOnPhone(page, path);
			const { paragraph, italic, commit, compose } = await openKeyboard(page);
			await paragraph.tap();
			await expect(page.getByLabel('Manuscript body')).toBeFocused();
			if (off === 'on') await italic.tap();
			await compose('first');
			await commit('first');
			await expect(paragraph).toHaveText('first');
			await expect(italic).toHaveAttribute('aria-pressed', String(off === 'on'));
			await italic.tap();
			await expect(italic).toHaveAttribute('aria-pressed', String(on === 'on'));
			// The button must also look like that, although the browser still treats it as hovered.
			const look = expect(italic);
			await (on === 'on' ? look.not : look).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');

			await compose('first ', [0, 5]);
			await compose('first n');
			await compose('first next');
			await commit('first next');
			await expect(paragraph).toHaveText('first next');
			await expect(paragraph.locator('em')).toHaveText(on === 'on' ? ' next' : 'first');
			await expect(italic).toHaveAttribute('aria-pressed', String(on === 'on'));

			// The next words keep the style, and the button still changes it.
			await commit(' ');
			await compose('more');
			await commit('more');
			await expect(paragraph.locator('em')).toHaveText(on === 'on' ? ' next more' : 'first');
			await italic.tap();
			await compose('x');
			await commit('x');
			await expect(paragraph.locator('em').last()).toHaveText(on === 'on' ? ' next more' : 'x');
		} finally {
			await rm(path, { force: true });
		}
	});

// The keyboard counts the equation as one character and the invisible one after it as another.
for (const [place, offset] of [
	['the text', 6],
	['the invisible character before it', 5]
] as const)
	test('keeps an equation when the keyboard deletes ' + place, async ({ page }) => {
		const path = 'test-' + randomUUID() + '.typdoc';
		try {
			await createOnPhone(page, path);
			const { paragraph, commit, compose } = await openKeyboard(page);
			await paragraph.tap();
			await expect(page.getByLabel('Manuscript body')).toBeFocused();
			await commit('let ');
			await page.keyboard.type('$x$');
			await page.keyboard.press('Tab');
			const equation = paragraph.locator('[data-kind="inlineEquation"]');
			await expect(equation.locator('img')).toBeVisible();
			await commit(',');
			await expect(paragraph).toContainText(',');
			await compose('', [offset, offset + 1]);
			await expect(paragraph).not.toContainText(',');
			await expect(equation).toHaveCount(1);
			// Typing goes on after the equation.
			await compose('so');
			await commit('so');
			await expect(paragraph).toHaveText('let \u2060so');
		} finally {
			await rm(path, { force: true });
		}
	});

test('touches an equation instead of its image, which the phone would offer to save', async ({
	page
}) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await createOnPhone(page, path);
		const { paragraph, commit } = await openKeyboard(page);
		await paragraph.tap();
		await expect(page.getByLabel('Manuscript body')).toBeFocused();
		await page.keyboard.type('$x + y$');
		await page.keyboard.press('Tab');
		await commit(' holds');
		const image = paragraph.locator('[data-kind="inlineEquation"] img');
		await expect(image).toBeVisible();
		const touched = await image.evaluate((element) => {
			const { x, y, width, height } = element.getBoundingClientRect();
			return document.elementFromPoint(x + width / 2, y + height / 2)?.getAttribute('data-kind');
		});
		expect(touched).toBe('inlineEquation');
		await paragraph.locator('[data-kind="inlineEquation"]').tap();
		await expect(page.getByLabel('Typst math')).toHaveValue('x + y');
	} finally {
		await rm(path, { force: true });
	}
});

test('joins and splits paragraphs without losing equations or lists', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	const text = (text: string) => ({ type: 'text', text });
	const paragraph = (...content: object[]) => ({ type: 'paragraph', content });
	const inline = { type: 'inlineEquation', attrs: { source: 'x' } };
	const manuscript = {
		schemaVersion: 10,
		metadata: { authors: [], language: 'en' },
		publication: { template: 'preprint', options: { fontSize: 12 } },
		content: {
			type: 'doc',
			content: [
				paragraph(text('one')),
				paragraph(inline, text(' two')),
				{ type: 'equation', attrs: { id: 'e', source: 'y' } },
				paragraph(text('three')),
				{ type: 'bulletList', content: [{ type: 'listItem', content: [paragraph(text('four'))] }] }
			]
		}
	};
	try {
		await writeFile(path, JSON.stringify(manuscript));
		await page.goto('/?open=' + path);
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		await expect(body.locator('[data-kind] img')).toHaveCount(2);
		const client = await page.context().newCDPSession(page);
		// These keyboards name no key and only ask the browser for a change.
		const press = (command: string) =>
			client.send('Input.dispatchKeyEvent', {
				type: 'rawKeyDown',
				key: 'Unidentified',
				windowsVirtualKeyCode: 229,
				commands: [command]
			} as never);
		const goTo = async (words: string, end = false) => {
			await body.getByText(words).tap();
			await page.keyboard.press(end ? 'End' : 'Home');
		};
		const equation = body.locator('p [data-kind="inlineEquation"]');

		await goTo('two');
		await press('deleteBackward');
		await expect(body.locator('p').first()).toHaveText('one\u2060 two');
		await expect(equation).toHaveCount(1);
		await page.keyboard.insertText('and ');
		await press('insertNewline');
		await expect(body.locator('p').nth(0)).toHaveText('oneand ');
		await expect(body.locator('p').nth(1)).toHaveText('\u2060 two');
		await expect(body.locator('br:not(.ProseMirror-trailingBreak)')).toHaveCount(0);

		await goTo('four');
		await press('deleteBackward');
		await expect(body.locator('ul')).toHaveCount(0);
		await expect(body).toContainText('four');
		await goTo('three');
		await press('deleteBackward');
		await expect(body).toContainText('three');
		await expect(body).toContainText('two');

		// As with other keyboards, an equation opens as text first.
		await goTo('two');
		// The first key selects it, and the second one leaves it.
		await page.keyboard.press('ArrowRight');
		await expect(equation).toHaveClass(/ProseMirror-selectednode/);
		await page.keyboard.press('ArrowRight');
		await expect(equation).not.toHaveClass(/ProseMirror-selectednode/);
		await press('deleteBackward');
		await expect(body.locator('p').nth(1)).toHaveText('$x two');
	} finally {
		await rm(path, { force: true });
	}
});

test('types after and deletes a selected equation at the end of a paragraph', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await createOnPhone(page, path);
		const { paragraph, commit, compose } = await openKeyboard(page);
		const client = await page.context().newCDPSession(page);
		// Phones announce every change with a key that has no name.
		const press = (...commands: string[]) =>
			client.send('Input.dispatchKeyEvent', {
				type: 'rawKeyDown',
				key: 'Unidentified',
				windowsVirtualKeyCode: 229,
				commands
			} as never);
		await paragraph.tap();
		await expect(page.getByLabel('Manuscript body')).toBeFocused();
		await commit('let ');
		await page.keyboard.type('$x$');
		await page.keyboard.press('Tab');
		const equation = paragraph.locator('[data-kind="inlineEquation"]');
		await expect(equation.locator('img')).toBeVisible();
		await page.keyboard.press('ArrowLeft');
		await expect(equation).toHaveClass(/ProseMirror-selectednode/);
		for (const text of ['b', 'be', 'be so']) {
			await press();
			await compose(text);
		}
		await commit('be so');
		await expect(paragraph).toHaveText('let \u2060be so');

		await equation.tap();
		await expect(equation).toHaveClass(/ProseMirror-selectednode/);
		await press('deleteBackward');
		await expect(equation).toHaveCount(0);
		await expect(paragraph).toHaveText('let be so');
	} finally {
		await rm(path, { force: true });
	}
});

test('starts a new line in the source of an equation with Enter', async ({ page }) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await createOnPhone(page, path);
		const { paragraph, commit } = await openKeyboard(page);
		const client = await page.context().newCDPSession(page);
		await paragraph.tap();
		await expect(page.getByLabel('Manuscript body')).toBeFocused();
		await page.keyboard.type('$$x$$');
		await page.keyboard.press('Tab');
		await page.getByLabel('Manuscript body').locator('[data-kind="equation"]').tap();
		const math = page.getByLabel('Typst math');
		await math.tap();
		await math.press('End');
		// Phones do not name the key.
		await client.send('Input.dispatchKeyEvent', {
			type: 'rawKeyDown',
			key: 'Unidentified',
			windowsVirtualKeyCode: 229,
			commands: ['insertNewline']
		} as never);
		await commit('y');
		await expect(math).toHaveValue('x\ny');
	} finally {
		await rm(path, { force: true });
	}
});
