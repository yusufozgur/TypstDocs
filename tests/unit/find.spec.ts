import { getSchema } from '@tiptap/core';
import { EditorState } from '@tiptap/pm/state';
import { expect, test } from 'vitest';
import { findMatches, replaceMatch } from '../../src/lib/components/editor/find.js';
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

test('replacing a word keeps its comments, link and formatting', () => {
	const comment = { type: 'comment', attrs: { id: 'c', text: 'Check this' } };
	const link = { type: 'link', attrs: { href: 'https://example.org' } };
	const doc = getSchema(documentExtensions).nodeFromJSON({
		type: 'doc',
		content: [
			{
				type: 'paragraph',
				content: [
					{ type: 'text', text: 'The ' },
					{ type: 'text', text: 'co', marks: [link] },
					{ type: 'text', text: 'lor', marks: [comment] },
					{ type: 'text', text: ' red' }
				]
			}
		]
	});
	const [match] = findMatches(doc, 'color');
	const { tr } = EditorState.create({ doc });
	const text = replaceMatch(tr, match, 'colour').doc.firstChild!.child(1);
	expect(text.text).toBe('colour');
	expect(text.marks.map(({ type }) => type.name).sort()).toEqual(['comment', 'link']);
	const empty = replaceMatch(EditorState.create({ doc }).tr, match, '');
	expect(empty.doc.textContent).toBe('The  red');
});
