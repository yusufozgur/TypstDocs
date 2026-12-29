import { expect, test } from 'vitest';
import { getSchema } from '@tiptap/core';
import { documentExtensions } from '../../src/lib/document/content.js';
import { listSections } from '../../src/lib/components/editor/extensions.js';
import { formatNumber } from '../../src/lib/components/editor/heading-numbers.svelte.js';

test('numbers headings by level in either style', () => {
	const doc = getSchema(documentExtensions).nodeFromJSON({
		type: 'doc',
		content: [1, 2, 2, 3, 1, 3, 2].map((level, i) => ({
			type: 'heading',
			attrs: { level, id: String(i) },
			content: [{ type: 'text', text: 'Heading' }]
		}))
	});
	const counts = listSections(doc).map((section) => section.counts!);
	expect(counts.map((value) => formatNumber(value, 'decimal'))).toEqual([
		'1.',
		'1.1',
		'1.2',
		'1.2.1',
		'2.',
		'2.0.1',
		'2.1'
	]);
	expect(formatNumber(counts[3], 'letters')).toBe('1.b.a');
	expect(formatNumber([1, 27], 'letters')).toBe('1.aa');
	expect(formatNumber([1, 2], 'none')).toBe('');
});

test('numbers references like a heading of level 1', () => {
	const heading = (level: number, id: string) => ({ type: 'heading', attrs: { level, id } });
	const doc = getSchema(documentExtensions).nodeFromJSON({
		type: 'doc',
		content: [
			heading(1, 'a'),
			heading(2, 'b'),
			{ type: 'bibliography', attrs: { files: ['a.bib'] } },
			heading(2, 'c'),
			heading(1, 'd')
		]
	});
	expect(listSections(doc).map(({ counts }) => formatNumber(counts!, 'decimal'))).toEqual([
		'1.',
		'1.1',
		'2.',
		'2.1',
		'3.'
	]);
});

test('names a section with the equations in its heading', () => {
	const doc = getSchema(documentExtensions).nodeFromJSON({
		type: 'doc',
		content: [
			{
				type: 'heading',
				attrs: { level: 1, id: 'a' },
				content: [
					{ type: 'inlineEquation', attrs: { source: 'x^2' } },
					{ type: 'text', text: ' grows' }
				]
			}
		]
	});
	expect(listSections(doc)[0].title).toBe('x^2 grows');
});
