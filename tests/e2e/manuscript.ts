import type { Page } from './test.js';

export async function createManuscript(page: Page, path: string) {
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

export const words = (text: string) => ({ type: 'text', text });
export const paragraph = (...content: object[]) => ({ type: 'paragraph', content });
export const title = (text: string) => ({ type: 'title', content: [words(text)] });
export const cite = (key: string, form = 'parenthetical') => ({
	type: 'citation',
	attrs: { key, form, supplement: '' }
});
export const figure = (caption: string, panels: object[] = []) => ({
	type: 'figure',
	attrs: { id: 'figure', panels, caption: [words(caption)] }
});
export function table(caption: string, ...rows: string[][]) {
	const cell = (text: string) => ({
		type: 'tableCell',
		attrs: { colspan: 1, rowspan: 1, colwidth: null },
		content: [text ? paragraph(words(text)) : { type: 'paragraph' }]
	});
	return {
		type: 'table',
		attrs: { id: 'table', caption: [words(caption)] },
		content: rows.map((row) => ({ type: 'tableRow', content: row.map(cell) }))
	};
}

export function manuscript(content: object[], template = 'preprint', authors: object[][] = []) {
	return JSON.stringify({
		schemaVersion: 10,
		metadata: { authors, language: 'en' },
		publication: { template, options: { fontSize: 10 } },
		content: { type: 'doc', content }
	});
}
