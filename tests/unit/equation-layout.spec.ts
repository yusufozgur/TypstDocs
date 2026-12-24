import { getSchema } from '@tiptap/core';
import { EditorState, NodeSelection } from '@tiptap/pm/state';
import { expect, test } from 'vitest';
import { documentExtensions } from '../../src/lib/document/content.js';
import { switchLayout } from '../../src/lib/components/editor/equation-layout.js';

const schema = getSchema(documentExtensions);
const text = (value: string) => ({ type: 'text', text: value });
const paragraph = (...content: object[]) => ({ type: 'paragraph', content });
const inline = { type: 'inlineEquation', attrs: { source: 'x' } };
const block = { type: 'equation', attrs: { id: 'e', source: 'x' } };

function select(...content: object[]) {
	const doc = schema.nodeFromJSON({ type: 'doc', content });
	let position = -1;
	doc.descendants((node, pos) => {
		if (/equation$/i.test(node.type.name)) position = pos;
	});
	return EditorState.create({ doc, selection: NodeSelection.create(doc, position) });
}

function result(state: EditorState) {
	const next = state.apply(switchLayout(state)!);
	next.doc.check();
	expect((next.selection as NodeSelection).node.attrs.source).toBe('x');
	return next;
}

test('switching to a block splits the sentence and switching back restores it', () => {
	const original = select(paragraph(text('Let '), inline, text(' be a number.')));
	const split = result(original);
	expect(split.doc.children.map((node) => [node.type.name, node.textContent])).toEqual([
		['paragraph', 'Let'],
		['equation', ''],
		['paragraph', 'be a number.']
	]);
	expect(result(split).doc.toJSON()).toEqual(original.doc.toJSON());
});

test('an equation alone in its paragraph leaves no empty paragraphs', () => {
	expect(result(select(paragraph(inline))).doc.childCount).toBe(1);
	expect(result(select(block)).doc.childCount).toBe(1);
});

test('a new sentence after the equation stays in its own paragraph', () => {
	const { doc } = result(select(paragraph(text('Given')), block, paragraph(text('Next.'))));
	expect(doc.children.map((node) => node.textContent)).toEqual(['Given ', 'Next.']);
});

test('keeps referenced equations and equations in lists unchanged', () => {
	const reference = { type: 'crossReference', attrs: { target: 'e' } };
	expect(switchLayout(select(block, paragraph(reference)))).toBeNull();
	const item = { type: 'listItem', content: [paragraph(inline)] };
	expect(switchLayout(select({ type: 'bulletList', content: [item] }))).toBeNull();
});
