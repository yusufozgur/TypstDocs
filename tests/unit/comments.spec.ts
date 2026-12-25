import { expect, test } from 'vitest';
import { getSchema } from '@tiptap/core';
import { EditorState, TextSelection } from '@tiptap/pm/state';
import { documentExtensions } from '../../src/lib/document/content.js';
import {
	addComment,
	canComment,
	changeComment,
	commentAt,
	listComments,
	removeComment
} from '../../src/lib/components/editor/comments.js';
import { preparePaste } from '../../src/lib/components/editor/clipboard.js';
import { countDocument, countSelection } from '../../src/lib/components/editor/counts.js';

const paragraph = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });

function open() {
	const doc = getSchema(documentExtensions).nodeFromJSON({
		type: 'doc',
		content: [paragraph('One two three'), paragraph('Four five')]
	});
	return EditorState.create({ doc });
}

function select(state: EditorState, from: number, to: number) {
	return state.apply(state.tr.setSelection(TextSelection.create(state.doc, from, to)));
}

test('adds, edits and removes a comment across paragraphs without changing the text', () => {
	let state = open();
	const before = state.doc;
	expect(canComment(state)).toBe(false);
	state = select(state, 5, 20);
	expect(canComment(state)).toBe(true);
	state = state.apply(addComment(state, 'a'));
	state = state.apply(changeComment(state, 'a', 'Check'));
	expect(listComments(state.doc)).toEqual([
		{ id: 'a', text: 'Check', quote: 'two threeFour', from: 5 }
	]);
	expect(commentAt(state.selection)).toBe('a');
	expect(state.apply(removeComment(state, 'a')).doc.eq(before)).toBe(true);
});

test('keeps overlapping comments apart', () => {
	let state = select(open(), 1, 8);
	state = state.apply(addComment(state, 'a'));
	state = select(state, 5, 14);
	state = state.apply(addComment(state, 'b'));
	state = state.apply(changeComment(state, 'a', 'First'));
	expect(listComments(state.doc).map(({ id, text, quote }) => [id, text, quote])).toEqual([
		['a', 'First', 'One two'],
		['b', '', 'two three']
	]);
	state = state.apply(removeComment(state, 'a'));
	expect(listComments(state.doc).map(({ id }) => id)).toEqual(['b']);
});

test('pastes a comment only if its text was cut', () => {
	let state = select(open(), 1, 4);
	state = state.apply(addComment(state, 'a'));
	const slice = state.doc.slice(1, 8);
	const found = (doc: typeof state.doc) => {
		const pasted = preparePaste(slice, doc);
		return listComments(state.schema.nodes.doc.create(null, pasted.content)).length;
	};
	expect(found(state.doc)).toBe(0);
	expect(found(state.apply(state.tr.delete(1, 8)).doc)).toBe(1);
});

test('counts the selected text, or the whole document', () => {
	const state = open();
	expect(countDocument(state.doc)).toMatchObject({ words: 5, selected: false });
	expect(countSelection(state.doc, state.selection)).toBeUndefined();
	expect(countSelection(state.doc, select(state, 5, 8).selection)).toEqual({
		words: 1,
		characters: 3,
		selected: true
	});
	// Words in separate paragraphs stay separate.
	expect(countSelection(state.doc, select(state, 9, 20).selection)?.words).toBe(2);
});
