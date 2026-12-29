import { expect, test } from 'vitest';
import { getSchema } from '@tiptap/core';
import { AllSelection, NodeSelection } from '@tiptap/pm/state';
import { copiedText } from '../../src/lib/components/editor/copied-text.js';
import { documentExtensions } from '../../src/lib/document/content.js';
import { textOf } from '../../src/lib/document/linked-text.js';

const schema = getSchema(documentExtensions);
const text = (value: string) => ({ type: 'text', text: value });
const item = (type: string, attrs: object) => ({ type, attrs });
const cite = (key: string, form = 'parenthetical', supplement = '') =>
	item('citation', { key, form, supplement });

function copy(...content: object[]) {
	const doc = schema.nodeFromJSON({ type: 'doc', content });
	return copiedText(doc, new AllSelection(doc), (id) => 'Section ' + id);
}
const line = (...content: object[]) => copy({ type: 'paragraph', content });

test('copies equations in Typst notation', () => {
	const inline = (source: string) => item('inlineEquation', { source });
	expect(line(text('so '), inline('x^2'), text(' holds'))).toBe('so $x^2$ holds');
	expect(line(inline(' a \\'))).toBe('$a \\ $');
	expect(line(text('a'), inline(''), text('b'))).toBe('ab');
	expect(line(inline('#a'))).toBe('$#a$');
	expect(
		copy(
			{ type: 'paragraph', content: [text('So')] },
			item('equation', { id: 'e', source: 'a &= b' }),
			{ type: 'paragraph', content: [text('holds')] }
		)
	).toBe('So\n\n$ a &= b $\n\nholds');
});

test('copies citations by their key', () => {
	expect(line(text('See '), cite('smith2020'), text('.'))).toBe('See @smith2020.');
	expect(line(cite('smith2020', 'prose'))).toBe('@smith2020');
	expect(line(cite('smith2020', 'parenthetical', ' p. 12'))).toBe('@smith2020[p. 12]');
});

test('copies footnotes, cross-references and a single selected item', () => {
	expect(
		line(
			text('See '),
			item('crossReference', { target: '2' }),
			item('footnote', { note: textOf('Or not') })
		)
	).toBe('See Section 2#footnote[Or not]');
	const equation = item('inlineEquation', { source: 'x' });
	const doc = schema.nodeFromJSON({
		type: 'doc',
		content: [{ type: 'paragraph', content: [text('a'), equation] }]
	});
	expect(copiedText(doc, NodeSelection.create(doc, 2), String)).toBe('$x$');
});
