import { getSchema } from '@tiptap/core';
import { expect, test } from 'vitest';
import { findMatches } from '../../src/lib/components/editor/find.js';
import { documentExtensions } from '../../src/lib/document/content.js';

test('search ignores case, keeps offsets around İ and treats symbols literally', () => {
	const document = getSchema(documentExtensions).nodeFromJSON({
		type: 'doc',
		content: [{ type: 'paragraph', content: [{ type: 'text', text: 'İİ Word (a+b)/2 word' }] }]
	});
	const found = (query: string) =>
		findMatches(document, query).map(({ from, to }) => document.textBetween(from, to));
	expect(found('word')).toEqual(['Word', 'word']);
	expect(found('(A+b)/2')).toEqual(['(a+b)/2']);
	expect(found('.')).toEqual([]);
});
