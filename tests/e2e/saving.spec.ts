import { expect, test } from './test.js';
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createManuscript } from './manuscript.js';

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
		// Closing saves first, and opening the file before that ends would not keep it open.
		await expect(page.getByLabel('Close ' + path)).toHaveCount(0);
		await page.locator('aside').getByRole('button', { name: path }).click();
		await expect(body.getByRole('heading', { name: 'Introduction' })).toBeVisible();
		await expect(titles).toHaveText(['Light & λ', 'Second title']);
		// The Document tab chooses the template and format before the preview opens.
		await page.getByRole('tab', { name: 'Document' }).click();
		await expect(page.getByLabel('Template')).toHaveValue('preprint');
		await page.getByLabel('Template').selectOption('default');
		await page.getByLabel('Export format').selectOption('typ');
		await expect(page.getByRole('region', { name: 'Typst source' })).toHaveCount(0);
		await expect.poll(() => readFile(path, 'utf8')).toContain('"template": "default"');
		const previewButton = page.getByRole('button', { name: 'Switch to preview' });
		await expect(previewButton).toBeVisible();
		const previewTooltip = page.getByText('Switch to preview', { exact: true });
		await expect(previewTooltip).toBeHidden();
		await previewButton.hover();
		await expect(previewTooltip).toBeInViewport();
		await previewButton.click();
		const back = page.getByRole('button', { name: 'Back to editor', exact: true });
		await expect(back).toBeInViewport();
		await expect(page.getByRole('region', { name: 'Typst source' })).toBeVisible();
		await expect(page.getByLabel('Template')).toHaveValue('default');
		await page.getByLabel('Export format').selectOption('pdf');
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
		// The list of files can have a status of its own while it loads.
		await expect(page.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible();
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
		// Closing saves first, and opening the file before that ends would not keep it open.
		await expect(second.getByLabel('Close ' + path)).toHaveCount(0);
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

test('edits and saves where the browser offers no random UUIDs, as over plain HTTP', async ({
	page
}) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	try {
		await page.addInitScript(() => Reflect.deleteProperty(Crypto.prototype, 'randomUUID'));
		await page.goto('/');
		await createManuscript(page, path);
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		await body.click();
		await page.keyboard.type('Word');
		await page.getByRole('tab', { name: 'Elements' }).click();
		await page.getByRole('button', { name: 'Figure', exact: true }).click();
		await expect
			.poll(() => readFile(path, 'utf8'))
			.toMatch(/"id": ?"[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}"/);
	} finally {
		await rm(path, { force: true });
	}
});

test('saves when the app goes to the background and shows changes when it returns', async ({
	page
}) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	const show = (state: string) =>
		page.evaluate((state) => {
			Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
			document.dispatchEvent(new Event('visibilitychange'));
		}, state);
	try {
		await page.goto('/');
		await createManuscript(page, path);
		const body = page.getByLabel('Manuscript body');
		await expect(body).toBeEditable();
		await body.click();
		// The usual save after a pause never comes.
		await page.clock.install();
		await page.clock.pauseAt(Date.now() + 1000);
		await page.keyboard.type('Typed last');
		await expect(page.getByRole('status')).toHaveText('Unsaved');
		await show('hidden');
		await expect.poll(() => readFile(path, 'utf8')).toContain('Typed last');
		await expect(page.getByRole('status')).toHaveText('Saved');

		await writeFile(
			path,
			(await readFile(path, 'utf8')).replace('Typed last', 'Changed elsewhere')
		);
		await show('visible');
		await expect(body).toContainText('Changed elsewhere');
	} finally {
		await rm(path, { force: true });
	}
});

test('keeps editing after the browser restores the page or another program saved', async ({
	page,
	baseURL
}) => {
	const path = 'test-' + randomUUID() + '.typdoc';
	const post = (data: object) =>
		page.request.post('/api/document', { headers: { origin: baseURL! }, data });
	try {
		await page.goto('/');
		const tokens: string[] = [];
		page.on('response', (response) => {
			if (!response.url().endsWith('/api/document')) return;
			void response
				.json()
				.then(({ token }: { token?: string }) => token && tokens.push(token))
				.catch(() => {});
		});
		await createManuscript(page, path);
		const body = page.getByLabel('Manuscript body');
		const status = page.getByRole('status');
		await expect(body).toBeEditable();
		await body.click();
		await page.keyboard.type('First');
		// Going back to the page before the edit was saved.
		await page.evaluate(() => {
			window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
		});
		await expect(body).toHaveAttribute('contenteditable', 'false');
		await page.evaluate(() => {
			window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
		});
		await expect(body).toBeEditable();
		await expect(status).toHaveText('Saved');
		expect(await readFile(path, 'utf8')).toContain('First');

		// The permission ends while another program changes the file, as during sleep.
		await expect.poll(() => tokens.length).toBeGreaterThan(1);
		await post({ action: 'close', path, token: tokens.at(-1) });
		await writeFile(path, (await readFile(path, 'utf8')).replace('First', 'Second'));
		await expect(body).toHaveText('Second', { timeout: 15000 });
		await expect(body).toBeEditable();
		await expect(status).toHaveText('Saved');
	} finally {
		await rm(path, { force: true });
	}
});
