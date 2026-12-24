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
