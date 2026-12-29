import { expect, test } from 'vitest';
import { getSchema } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { EditorState, NodeSelection, TextSelection } from '@tiptap/pm/state';
import {
	canLink,
	linkAt,
	readAddress,
	removeLink,
	setLink,
	setLinkText
} from '../../src/lib/components/editor/links.js';
import { documentExtensions } from '../../src/lib/document/content.js';

const schema = getSchema(documentExtensions);
const href = 'https://example.com';

function stateOf(content: object[], from: number, to = from) {
	const doc = schema.nodeFromJSON({ type: 'doc', content });
	return EditorState.create({ doc, selection: TextSelection.create(doc, from, to) });
}
const paragraph = (...content: object[]) => ({ type: 'paragraph', content });
const text = (value: string, ...marks: object[]) => ({
	type: 'text',
	text: value,
	...(marks.length && { marks })
});
const linkTo = (address: string) => ({ type: 'link', attrs: { href: address } });
const contentOf = (doc: Node) => (doc.toJSON() as { content: unknown[] }).content;

test.each([
	[' https://example.com/a?b=c ', 'https://example.com/a?b=c'],
	['HTTPS://Example.com', 'https://Example.com'],
	['example.com/paper', 'https://example.com/paper'],
	['localhost:3000', 'https://localhost:3000'],
	['ada@example.com', 'mailto:ada@example.com'],
	['mailto:ada@example.com', 'mailto:ada@example.com'],
	['javascript:alert(1)', undefined],
	['file:///etc/passwd', undefined],
	['two words.com', undefined],
	['https://', undefined],
	['word', undefined],
	['', undefined]
])('reads %j as an address', (typed, address) => {
	expect(readAddress(typed)).toBe(address);
});

test('links the selected text, changes the whole link and removes it', () => {
	const bold = { type: 'bold' };
	let state = stateOf([paragraph(text('See '), text('the', bold), text(' paper now'))], 5, 14);
	state = state.apply(setLink(state, href));
	expect(contentOf(state.doc)).toEqual([
		paragraph(
			text('See '),
			text('the', linkTo(href), bold),
			text(' paper', linkTo(href)),
			text(' now')
		)
	]);
	state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, 6)));
	expect(linkAt(state.selection)).toEqual({ from: 5, to: 14, href, text: 'the paper' });
	state = state.apply(setLink(state, 'https://other.org'));
	expect(linkAt(state.selection)).toMatchObject({ from: 5, to: 14, href: 'https://other.org' });
	state = state.apply(removeLink(state));
	expect(linkAt(state.selection)).toBeUndefined();
	expect(state.doc.textContent).toBe('See the paper now');
});

test('inserts the address where no text is selected', () => {
	const state = stateOf([paragraph(text('Mail '))], 6);
	expect(contentOf(state.apply(setLink(state, 'mailto:ada@example.com')).doc)).toEqual([
		paragraph(text('Mail '), text('ada@example.com', linkTo('mailto:ada@example.com')))
	]);
});

test('finds a link only around the cursor, not beside it', () => {
	const content = [paragraph(text('a '), text('link', linkTo(href)), text(' b'))];
	const found = [3, 5, 7].map((position) => !!linkAt(stateOf(content, position).selection));
	expect(found).toEqual([false, true, false]);
	expect(linkAt(stateOf(content, 2, 5).selection)).toBeUndefined();
	expect(linkAt(stateOf(content, 3, 9).selection)).toBeUndefined();
	expect(linkAt(stateOf(content, 3, 7).selection)).toBeDefined();
});

test('offers links only where the manuscript can store them', () => {
	const code = [{ type: 'codeBlock', content: [text('code')] }];
	expect(canLink(stateOf(code, 2))).toBe(false);
	expect(canLink(stateOf(code, 1, 3))).toBe(false);
	expect(canLink(stateOf([{ type: 'title', content: [text('Title')] }], 1, 3))).toBe(false);
	const state = stateOf([paragraph({ type: 'inlineEquation', attrs: { source: 'x' } })], 1);
	expect(canLink(state)).toBe(true);
	const selected = state.apply(state.tr.setSelection(NodeSelection.create(state.doc, 1)));
	expect(canLink(selected)).toBe(false);
});

test.each([
	['the new paper', ['the', ' new paper']],
	['a paper', ['a', ' paper']],
	['the', ['the']],
	['x', ['x']]
])('changes the text of a link to %j and keeps the formatting of the rest', (changed, parts) => {
	const bold = { type: 'bold' };
	const content = [
		paragraph(
			text('See '),
			text('the', linkTo(href), bold),
			text(' paper', linkTo(href)),
			text('.')
		)
	];
	let state = stateOf(content, 7);
	state = state.apply(setLinkText(state, changed));
	expect(contentOf(state.doc)).toEqual([
		paragraph(
			text('See '),
			text(parts[0], linkTo(href), bold),
			...parts.slice(1).map((part) => text(part, linkTo(href))),
			text('.')
		)
	]);
	// The card of the link stays open.
	expect(linkAt(state.selection)).toMatchObject({ href, text: changed });
});

test('keeps the text of a link that contains an equation', () => {
	const marks = [linkTo(href)];
	const equation = { type: 'inlineEquation', attrs: { source: 'x' }, marks };
	const state = stateOf([paragraph(text('ab', ...marks), equation)], 2);
	expect(linkAt(state.selection)).not.toHaveProperty('text');
	expect(setLinkText(state, 'new').docChanged).toBe(false);
});

test('inserts a new link with its own text', () => {
	const state = stateOf([paragraph(text('See '))], 5);
	const { doc } = state.apply(setLink(state, href, ' this page '));
	expect(contentOf(doc)).toEqual([paragraph(text('See '), text('this page', linkTo(href)))]);
});
