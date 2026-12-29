import { expect, test } from 'vitest';
import { getSchema } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { EditorState, TextSelection } from '@tiptap/pm/state';
import {
	acceptEquation,
	suggestedEquation,
	suggestEquations
} from '../../src/lib/components/editor/typed-equation.js';
import { documentExtensions } from '../../src/lib/document/content.js';

const schema = getSchema(documentExtensions);
const text = (value: string, ...marks: object[]) => ({
	type: 'text',
	text: value,
	...(marks.length && { marks })
});
const paragraph = (...content: object[]) => ({
	type: 'paragraph',
	...(content.length && { content })
});
const contentOf = (doc: Node) => (doc.toJSON() as { content: unknown[] }).content;

// Types the last dollar sign at a position.
function type(content: object[], position: number) {
	const doc = schema.nodeFromJSON({ type: 'doc', content });
	const selection = TextSelection.create(doc, position);
	const state = EditorState.create({ doc, selection, plugins: [suggestEquations()] });
	return state.apply(state.tr.insertText('$'));
}

test.each([
	['$x^2', { source: 'x^2', block: false }],
	['so $x', { source: 'x', block: false }],
	['$a$ and $b + c', { source: 'b + c', block: false }],
	['$$x^2$', { source: 'x^2', block: true }],
	['so $$ x^2 $', { source: 'x^2', block: true }],
	['$$x^2', undefined],
	['$', undefined],
	['$$$', undefined],
	['$$ $', undefined],
	['$x$', undefined],
	['$5 and ', undefined],
	['$ x', undefined],
	['x', undefined]
])('reads %j before a dollar sign', (typed, expected) => {
	const suggestion = suggestedEquation(type([paragraph(text(typed))], typed.length + 1));
	if (expected) expect(suggestion).toMatchObject(expected);
	else expect(suggestion).toBeUndefined();
});

test('splits the paragraph around a block equation', () => {
	const state = type([paragraph(text('So $$x$ holds'))], 8);
	const { doc, selection } = state.apply(acceptEquation(state)!);
	expect(contentOf(doc)).toMatchObject([
		paragraph(text('So')),
		{ type: 'equation', attrs: { source: 'x' } },
		paragraph(text('holds'))
	]);
	expect(selection.$from.parent.textContent).toBe('holds');
});

test('adds a line after a block equation at the end', () => {
	const state = type([paragraph(text('$$x$'))], 5);
	const { doc, selection } = state.apply(acceptEquation(state)!);
	expect(contentOf(doc)).toMatchObject([{ type: 'equation' }, { type: 'paragraph' }]);
	expect(selection.$from.parent.type.name).toBe('paragraph');
});

test('offers only inline equations in lists', () => {
	const item = { type: 'listItem', content: [paragraph(text('$$x$'))] };
	expect(suggestedEquation(type([{ type: 'bulletList', content: [item] }], 7))).toMatchObject({
		source: 'x',
		block: false
	});
});

test('keeps comments, and leaves other items in the text alone', () => {
	const comment = {
		type: 'comment',
		attrs: { id: '00000000-0000-4000-8000-000000000001', text: 'Check' }
	};
	const state = type([paragraph(text('$$x$', comment), text('.'))], 5);
	const { doc } = state.apply(acceptEquation(state)!);
	expect(contentOf(doc)).toMatchObject([
		paragraph({ type: 'inlineEquation', attrs: { source: 'x' }, marks: [comment] }, text('.'))
	]);
	const equation = { type: 'inlineEquation', attrs: { source: 'y' } };
	const mixed = type([paragraph(text('$x'), equation)], 4);
	expect(suggestedEquation(mixed)).toBeUndefined();
});
