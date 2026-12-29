import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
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

for (const [on, off] of [
	['off', 'on'],
	['on', 'off']
])
	test('turns italic ' + on + ' after a word that the keyboard then replaces', async ({ page }) => {
		const path = 'test-' + randomUUID() + '.typdoc';
		try {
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
