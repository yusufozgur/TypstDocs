import { expect, test } from 'vitest';
import { createDocument } from '../../src/lib/document/defaults.js';
import { relocate } from '../../src/lib/document/relocate.js';
import { validateDocument } from '../../src/lib/document/schema.js';

function manuscript(image: string, bib: string) {
	const document = createDocument();
	document.content.content = [
		{
			type: 'figure',
			attrs: { id: 'a', caption: [], panels: [{ src: image, width: 100, breakBefore: false }] }
		},
		{ type: 'bibliography', attrs: { files: [bib] } }
	];
	return validateDocument(document);
}

test.each([
	['paper.typdoc', 'drafts/paper.typdoc', '../plots/a.png', '../refs.bib'],
	['paper.typdoc', 'plots/paper.typdoc', 'a.png', '../refs.bib'],
	['paper.typdoc', 'plots/old/paper.typdoc', '../a.png', '../../refs.bib']
])('keeps the files of a manuscript moved from %s to %s, and back', (from, to, image, bib) => {
	const document = manuscript('plots/a.png', 'refs.bib');
	expect(relocate(document, from, to)).toBe(true);
	expect(document).toEqual(manuscript(image, bib));
	expect(relocate(document, to, from)).toBe(true);
	expect(document).toEqual(manuscript('plots/a.png', 'refs.bib'));
});

test('reports that a renamed manuscript needs no changes', () => {
	expect(relocate(manuscript('./a.png', 'refs.bib'), 'a.typdoc', 'b.typdoc')).toBe(false);
});

test.each([
	['paper.typdoc', 'paper.typdoc', 'a.png', 'refs.bib'],
	['paper.typdoc', 'drafts/paper.typdoc', '../a.png', '../refs.bib'],
	['plots/paper.typdoc', 'plots/paper.typdoc', '../a.png', '../refs.bib']
])('follows an image that moves while %s becomes %s', (from, to, image, bib) => {
	const start = from.startsWith('plots/') ? ['a.png', '../refs.bib'] : ['plots/a.png', 'refs.bib'];
	const document = manuscript(start[0], start[1]);
	const moved = (path: string) => (path === 'plots/a.png' ? 'a.png' : path);
	expect(relocate(document, from, to, moved)).toBe(true);
	expect(document).toEqual(manuscript(image, bib));
});

test('leaves a manuscript alone when another file moves', () => {
	const moved = (path: string) => (path === 'b.png' ? 'c.png' : path);
	expect(relocate(manuscript('./a.png', 'refs.bib'), 'a.typdoc', 'a.typdoc', moved)).toBe(false);
});
