import { Fragment, type Node } from '@tiptap/pm/model';
import { NodeSelection, type EditorState } from '@tiptap/pm/state';

function isReferenced(doc: Node, id: string) {
	let found = false;
	doc.descendants((node) => {
		if (node.type.name === 'crossReference' && node.attrs.target === id) found = true;
	});
	return found;
}

// Puts a block equation in place of part of a paragraph, and splits the paragraph around it.
export function placeBlock(state: EditorState, from: number, to: number, source: string) {
	const $from = state.doc.resolve(from);
	const { paragraph, equation: type } = state.schema.nodes;
	if ($from.depth !== 1 || $from.parent.type !== paragraph) return null;
	const { content } = $from.parent;
	const text = (start: number, end: number) => $from.parent.textBetween(start, end);
	let start = $from.parentOffset;
	let end = start + to - from;
	while (start > 0 && text(start - 1, start) === ' ') start--;
	while (end < content.size && text(end, end + 1) === ' ') end++;
	const nodes = [type.create({ id: crypto.randomUUID(), source })];
	if (start > 0) nodes.unshift(paragraph.create(null, content.cut(0, start)));
	if (end < content.size) nodes.push(paragraph.create(null, content.cut(end)));
	const tr = state.tr.replaceWith($from.before(), $from.after(), nodes);
	const position = $from.before() + (start > 0 ? nodes[0].nodeSize : 0);
	return tr.setSelection(NodeSelection.create(tr.doc, position));
}

// Joins the preceding paragraph, and the following one if it continues the sentence.
function toInline(state: EditorState, equation: Node) {
	if (isReferenced(state.doc, String(equation.attrs.id))) return null;
	const { paragraph, inlineEquation } = state.schema.nodes;
	const { from, to } = state.selection;
	const before = state.doc.resolve(from).nodeBefore;
	const after = state.doc.resolve(to).nodeAfter;
	const space = Fragment.from(state.schema.text(' '));
	let content = Fragment.empty;
	let start = from;
	let end = to;
	if (before?.type === paragraph) {
		start -= before.nodeSize;
		content = before.content;
		if (/[\p{L}\p{N}.,;:!?)]$/u.test(before.textContent)) content = content.append(space);
	}
	const offset = content.size;
	content = content.append(
		Fragment.from(inlineEquation.create({ source: String(equation.attrs.source) }))
	);
	if (after?.type === paragraph && /^[^\p{Lu}]/u.test(after.textContent)) {
		end += after.nodeSize;
		if (/^[\p{L}\p{N}(]/u.test(after.textContent)) content = content.append(space);
		content = content.append(after.content);
	}
	const tr = state.tr.replaceWith(start, end, paragraph.create(null, content));
	return tr.setSelection(NodeSelection.create(tr.doc, start + 1 + offset));
}

// Switches the selected equation between inline and block, or returns null when it cannot.
export function switchLayout(state: EditorState) {
	if (!(state.selection instanceof NodeSelection)) return null;
	const { node } = state.selection;
	if (node.type.name === 'equation') return toInline(state, node);
	if (node.type.name === 'inlineEquation') {
		const { from, to } = state.selection;
		return placeBlock(state, from, to, String(node.attrs.source));
	}
	return null;
}
