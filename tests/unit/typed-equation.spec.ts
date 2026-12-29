import { expect, test } from 'vitest';
import { getSchema } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { EditorState, TextSelection, type Transaction } from '@tiptap/pm/state';
import {
	acceptEquation,
	openEquation,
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

// Selects part of a paragraph after a change to it.
function select(content: string, from: number, to: number) {
	const doc = schema.nodeFromJSON({ type: 'doc', content: [paragraph(text(content))] });
	const state = EditorState.create({ doc, plugins: [suggestEquations()] });
	const tr = state.tr.insertText(' ', doc.content.size - 1);
	return state.apply(tr.setSelection(TextSelection.create(tr.doc, from, to)));
}

test.each([
	['so $x^2$ holds', 5, 8, { from: 4, to: 9, source: 'x^2', block: false }],
	['so $x^2$ holds', 8, 5, { from: 4, to: 9, source: 'x^2', block: false }],
	['so $$x$$ holds', 6, 7, { from: 4, to: 9, source: 'x', block: true }],
	['so $x$$ holds', 5, 6, undefined],
	['so $$$x$$$', 7, 8, undefined],
	['so $x y$', 5, 6, undefined],
	['so x', 4, 5, undefined]
])('reads the text selected in %j from %i to %i', (content, from, to, expected) => {
	const suggestion = suggestedEquation(select(content, from, to));
	if (expected) expect(suggestion).toMatchObject(expected);
	else expect(suggestion).toBeUndefined();
});

test.each([
	['so $x^2$ holds', 4, 'x^2'],
	['so $x^2$ holds', 6, 'x^2'],
	['so $x^2$ holds', 9, 'x^2'],
	['so $x^2$ holds', 3, undefined],
	['so $x^2$ holds', 10, undefined],
	['so $$ x $$ holds', 5, 'x'],
	['$x$and$y$', 5, undefined],
	['$x$and$y$', 8, 'y'],
	['costs $5 or $6', 8, undefined],
	['costs $5-$6', 9, undefined],
	['costs $5 ($x$)', 14, 'x'],
	['$$$x$$$', 5, undefined]
])('finds the equation in %j with the cursor at %i', (content, position, source) => {
	expect(suggestedEquation(select(content, position, position))?.source).toBe(source);
});

test('hides a suggestion until the cursor leaves its text', () => {
	const move = (state: EditorState, position: number) =>
		state.apply(state.tr.setSelection(TextSelection.create(state.doc, position)));
	let state = select('so $x^2$ or $y$', 9, 9);
	const [plugin] = state.plugins;
	const press = (key: string) =>
		plugin.props.handleKeyDown!.call(
			plugin,
			{ state, editable: true, dispatch: (tr: Transaction) => (state = state.apply(tr)) } as never,
			{ key } as KeyboardEvent
		);
	expect(press('Escape')).toBe(true);
	expect(suggestedEquation(state)).toBeUndefined();
	state = move(state, 6);
	expect(suggestedEquation(state)).toBeUndefined();
	// Typing before the text or in it changes nothing.
	state = state.apply(state.tr.insertText('and ', 1).insertText('1', 10));
	expect(suggestedEquation(state)).toBeUndefined();
	expect(press('Tab')).toBe(false);
	expect(suggestedEquation(move(state, 19))?.source).toBe('y');
	state = move(move(state, 1), 9);
	expect(suggestedEquation(state)).toBeDefined();
});

test('turns an inline equation back into text without one dollar sign', () => {
	const comment = {
		type: 'comment',
		attrs: { id: '00000000-0000-4000-8000-000000000001', text: 'Check' }
	};
	const open = (source: string, position: number, backward: boolean) => {
		const equation = { type: 'inlineEquation', attrs: { source }, marks: [comment] };
		const content = [paragraph(text('a '), equation, text(' b'))];
		const doc = schema.nodeFromJSON({ type: 'doc', content });
		const selection = TextSelection.create(doc, position);
		const tr = openEquation(EditorState.create({ doc, selection }), backward);
		return tr && { content: contentOf(tr.doc), cursor: tr.selection.from };
	};
	const opened = (value: string, cursor: number) => ({
		content: [paragraph(text('a '), text(value, comment), text(' b'))],
		cursor
	});
	expect(open('x^2', 4, true)).toMatchObject(opened('$x^2', 7));
	expect(open('x^2', 3, false)).toMatchObject(opened('x^2$', 3));
	expect(open('a \\\n b', 4, true)).toMatchObject(opened('$a \\ b', 9));
	// Elsewhere, and for an empty equation, the keys delete as usual.
	expect(open('x^2', 3, true)).toBeNull();
	expect(open('x^2', 4, false)).toBeNull();
	expect(open('', 4, true)).toBeNull();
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
