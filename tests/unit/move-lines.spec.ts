import { getSchema } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { history, undo } from '@tiptap/pm/history';
import { CellSelection } from '@tiptap/pm/tables';
import { EditorState, NodeSelection, TextSelection } from '@tiptap/pm/state';
import { expect, test } from 'vitest';
import { foldSections, listFolds } from '../../src/lib/components/editor/folding.js';
import { moveLines } from '../../src/lib/components/editor/move-lines.js';
import { documentExtensions } from '../../src/lib/document/content.js';

const schema = getSchema(documentExtensions);
const node = (type: string, ...content: (Node | string)[]) =>
	schema.nodes[type].create(
		type === 'heading' ? { level: 1, id: String(content[0]) } : null,
		content.map((child) => (typeof child === 'string' ? schema.text(child) : child))
	);
const p = (text: string) => node('paragraph', ...(text ? [text] : []));
const li = (text: string, ...rest: Node[]) => node('listItem', p(text), ...rest);

function start(...content: Node[]) {
	const doc = node('doc', ...content);
	doc.check();
	return EditorState.create({ doc, plugins: [history(), foldSections()] });
}
function find(doc: Node, text: string) {
	let found = -1;
	doc.descendants((child, pos) => {
		if (child.isText && child.text!.includes(text)) found = pos + child.text!.indexOf(text);
	});
	expect(found).toBeGreaterThan(-1);
	return found;
}
/** Selects from the start of one text to the end of another. */
function select(state: EditorState, from: string, to?: string) {
	const anchor = find(state.doc, from);
	const head = to === undefined ? anchor : find(state.doc, to) + to.length;
	return state.apply(state.tr.setSelection(TextSelection.create(state.doc, anchor, head)));
}
function move(state: EditorState, direction: 'up' | 'down') {
	expect(moveLines(direction)(state, (tr) => (state = state.apply(tr)))).toBe(true);
	state.doc.check();
	return state;
}
const lines = (state: EditorState) => state.doc.textBetween(0, state.doc.content.size, '|', '*');
const selected = ({ doc, selection }: EditorState) =>
	doc.textBetween(selection.from, selection.to, '|');

test('moves a line past its neighbour, stops at the edge and undoes each step', () => {
	let state = select(start(p('a'), p('b'), p('c')), 'c');
	state = move(move(state, 'up'), 'up');
	expect(lines(state)).toBe('c|a|b');
	expect(state.selection.$from.parent.textContent).toBe('c');
	expect(move(state, 'up')).toBe(state);
	undo(state, (tr) => (state = state.apply(tr)));
	expect(lines(state)).toBe('a|c|b');
});

test('moves all selected lines and keeps them selected', () => {
	let state = select(start(p('a'), p('bb'), p('cc'), p('d')), 'bb', 'cc');
	state = move(state, 'down');
	expect(lines(state)).toBe('a|d|bb|cc');
	expect(selected(state)).toBe('bb|cc');
	state = move(move(state, 'up'), 'up');
	expect(lines(state)).toBe('bb|cc|a|d');
	expect(selected(state)).toBe('bb|cc');
});

test('leaves out a line that the selection only touches', () => {
	for (const [direction, result] of [
		['up', 'b|a|c'],
		['down', 'a|c|b']
	] as const) {
		let state = start(p('a'), p('b'), p('c'));
		const { doc, tr } = state;
		state = state.apply(tr.setSelection(TextSelection.create(doc, find(doc, 'b'), find(doc, 'c'))));
		state = move(state, direction);
		expect(lines(state)).toBe(result);
		expect(selected(state)).toBe('b');
	}
});

test('moves a selected block', () => {
	let state = start(p('a'), schema.nodes.equation.create({ id: 'e', source: 'x' }), p('b'));
	state = state.apply(state.tr.setSelection(NodeSelection.create(state.doc, 3)));
	state = move(state, 'down');
	expect(state.doc.child(2).type.name).toBe('equation');
	expect((state.selection as NodeSelection).node.type.name).toBe('equation');
	state = move(move(state, 'up'), 'up');
	expect(state.doc.child(0).type.name).toBe('equation');
	expect((state.selection as NodeSelection).node.type.name).toBe('equation');
});

test('moves list items with their nested lists, and a whole list when all of it is selected', () => {
	const list = node('bulletList', li('one', node('bulletList', li('x'), li('y'))), li('two'));
	const state = start(p('a'), list, p('b'));
	expect(lines(move(select(state, 'one'), 'down'))).toBe('a|two|one|x|y|b');
	expect(lines(move(select(state, 'y'), 'up'))).toBe('a|one|y|x|two|b');
	expect(lines(move(select(state, 'two'), 'down'))).toBe('a|one|x|y|two|b');
	expect(lines(move(select(state, 'one', 'two'), 'down'))).toBe('a|b|one|x|y|two');
	expect(lines(move(select(state, 'b'), 'up'))).toBe('a|b|one|x|y|two');
	// The nested list cannot take the place of the item's own text.
	const single = start(node('bulletList', li('one', node('bulletList', li('x')))));
	expect(lines(move(select(single, 'x'), 'up'))).toBe('one|x');
});

test('moves table rows below the header', () => {
	const row = (type: string, a: string, b: string) =>
		node('tableRow', node(type, p(a)), node(type, p(b)));
	const table = node(
		'table',
		row('tableHeader', 'h1', 'h2'),
		row('tableCell', 'a1', 'a2'),
		row('tableCell', 'b1', 'b2')
	);
	const state = start(p('p'), table);
	expect(lines(move(select(state, 'b2'), 'up'))).toBe('p|h1|h2|b1|b2|a1|a2');
	expect(lines(move(select(state, 'a1'), 'up'))).toBe('p|h1|h2|a1|a2|b1|b2');
	expect(lines(move(select(state, 'h1'), 'down'))).toBe('p|h1|h2|a1|a2|b1|b2');
	const cell = (text: string) => find(state.doc, text) - 2;
	const cells = CellSelection.create(state.doc, cell('a2'), cell('a1'));
	const moved = move(state.apply(state.tr.setSelection(cells)), 'down');
	expect(lines(moved)).toBe('p|h1|h2|b1|b2|a1|a2');
	expect(moved.selection).toBeInstanceOf(CellSelection);
	const all = CellSelection.create(state.doc, cell('h1'), cell('b2'));
	expect(lines(move(state.apply(state.tr.setSelection(all)), 'up'))).toBe('h1|h2|a1|a2|b1|b2|p');
});

test('moves lines inside a code block, and the block when all of it is selected', () => {
	const comment = schema.marks.comment.create({ id: 'c', text: 'Note' });
	const code = schema.nodes.codeBlock.create(null, [
		schema.text('aa\n'),
		schema.text('bbb', [comment]),
		schema.text('\n\nd')
	]);
	const state = start(p('p'), code);
	let moved = move(select(state, 'bbb', 'bbb'), 'up');
	expect(lines(moved)).toBe('p|bbb\naa\n\nd');
	expect(selected(moved)).toBe('bbb');
	expect(moved.doc.nodeAt(find(moved.doc, 'bbb'))!.marks).toHaveLength(1);
	moved = move(move(moved, 'down'), 'down');
	expect(lines(moved)).toBe('p|aa\n\nbbb\nd');
	moved = move(moved, 'down');
	expect(lines(moved)).toBe('p|aa\n\nd\nbbb');
	expect(selected(moved)).toBe('bbb');
	expect(move(moved, 'down')).toBe(moved);
	const at = find(state.doc, 'aa');
	const whole = TextSelection.create(state.doc, at, at + code.content.size);
	expect(lines(move(state.apply(state.tr.setSelection(whole)), 'up'))).toBe('aa\nbbb\n\nd|p');
});

test('moves a collapsed section as one, and other lines past it', () => {
	let state = start(p('a'), node('heading', 'One'), p('x'), p('y'), node('heading', 'Two'));
	const fold = listFolds(state.doc)[0];
	const key = state.plugins[1];
	state = select(state, 'a').apply(state.tr.setMeta(key, fold.id));
	const folded = () => (key.getState(state) as { folded: Set<string> }).folded.size;
	expect(folded()).toBe(1);
	expect(lines(move(select(state, 'Two'), 'up'))).toBe('a|Two|One|x|y');
	state = move(select(state, 'One'), 'down');
	expect(lines(state)).toBe('a|Two|One|x|y');
	expect(folded()).toBe(1);
	state = move(move(state, 'up'), 'up');
	expect(lines(state)).toBe('One|x|y|a|Two');
});
