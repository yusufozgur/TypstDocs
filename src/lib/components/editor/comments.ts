import type { Node } from '@tiptap/pm/model';
import { NodeSelection, type EditorState, type Selection } from '@tiptap/pm/state';
import { joinTyping } from './typing-history.js';

export type Comment = { id: string; text: string; quote: string; from: number };

// Lists the comments in the order of their text.
export function listComments(doc: Node) {
	const comments = new Map<string, Comment>();
	doc.descendants((node, from) => {
		for (const { type, attrs } of node.marks) {
			if (type.name !== 'comment') continue;
			const id = String(attrs.id);
			const comment = comments.get(id) ?? { id, text: String(attrs.text), quote: '', from };
			comment.quote += node.text ?? (node.type.name === 'hardBreak' ? ' ' : '…');
			comments.set(id, comment);
		}
	});
	return [...comments.values()];
}

// Finds the comment at the cursor or at the start of the selected text.
export function commentAt({ $from }: Selection) {
	const marks = [$from.nodeAfter, $from.nodeBefore].flatMap((node) => node?.marks ?? []);
	return String(marks.find((mark) => mark.type.name === 'comment')?.attrs.id ?? '');
}

export function canComment(state: EditorState) {
	const { selection, doc } = state;
	// A selected equation or citation shows its own card in the margin.
	if (selection.empty || selection instanceof NodeSelection) return false;
	return selection.ranges.some(({ $from, $to }) => {
		let found = false;
		doc.nodesBetween($from.pos, $to.pos, (node) => {
			found ||= node.isInline;
		});
		return found;
	});
}

export function addComment(state: EditorState, id: string) {
	const { selection, schema, tr } = state;
	for (const { $from, $to } of selection.ranges)
		tr.addMark($from.pos, $to.pos, schema.marks.comment.create({ id, text: '' }));
	return tr;
}

function replaceComment(state: EditorState, id: string, text?: string) {
	const { doc, tr } = state;
	doc.descendants((node, from) => {
		const mark = node.marks.find(({ type, attrs }) => type.name === 'comment' && attrs.id === id);
		if (!mark) return;
		const to = from + node.nodeSize;
		tr.removeMark(from, to, mark);
		if (text !== undefined) tr.addMark(from, to, mark.type.create({ id, text }));
	});
	return tr;
}

export function changeComment(state: EditorState, id: string, text: string) {
	return joinTyping(state, replaceComment(state, id, text));
}

export function removeComment(state: EditorState, id: string) {
	return replaceComment(state, id);
}
