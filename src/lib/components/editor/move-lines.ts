import { closeHistory } from '@tiptap/pm/history';
import type { ResolvedPos } from '@tiptap/pm/model';
import {
	Selection,
	TextSelection,
	type Command,
	type EditorState,
	type Transaction
} from '@tiptap/pm/state';
import { isHidden } from './folding.js';

type Lines = { $from: ResolvedPos; $to: ResolvedPos };

function selectedLines({ doc, selection }: EditorState): Lines {
	const { ranges, empty } = selection;
	const $from = ranges.map((range) => range.$from).reduce((a, b) => (b.pos < a.pos ? b : a));
	const $to = ranges.map((range) => range.$to).reduce((a, b) => (b.pos > a.pos ? b : a));
	// A selection that ends at the start of a line shows nothing of that line as selected.
	if (selection instanceof TextSelection && !empty && !$to.parentOffset && !$from.sameParent($to))
		return { $from, $to: Selection.findFrom(doc.resolve($to.before()), -1)?.$to ?? $to };
	return { $from, $to };
}

/** Swaps lines of a code block. Returns false if they are all selected, so that the block moves. */
function moveCode(tr: Transaction, { $from, $to }: Lines, up: boolean) {
	const code = $from.parent;
	if (!code.type.spec.code || !$from.sameParent($to)) return false;
	const text = code.textContent;
	const lineStart = (offset: number) => text.slice(0, offset).lastIndexOf('\n') + 1;
	const lineEnd = (offset: number) => (text + '\n').indexOf('\n', offset);
	const ownBreak = $to.pos > $from.pos && text[$to.parentOffset - 1] === '\n';
	const last = $to.parentOffset - (ownBreak ? 1 : 0);
	const from = lineStart($from.parentOffset);
	const to = lineEnd(last);
	if (from === 0 && to === text.length) return false;
	if (up ? from === 0 : to === text.length) return true;

	const start = $from.start();
	const { anchor, head } = tr.selection;
	const other = up
		? { from: lineStart(from - 1), to: from - 1 }
		: { from: to + 1, to: lineEnd(to + 1) };
	const cut = (a: number, b: number) => code.content.cut(a, b);
	// The parts keep their marks, which hold the comments.
	const parts = up
		? [cut(from, to), cut(from - 1, from), cut(other.from, other.to)]
		: [cut(other.from, other.to), cut(to, to + 1), cut(from, to)];
	tr.replaceWith(
		start + Math.min(from, other.from),
		start + Math.max(to, other.to),
		parts[0].append(parts[1]).append(parts[2])
	);
	const shift = (other.to - other.from + 1) * (up ? -1 : 1);
	const place = (position: number) => Math.min(position, start + last) + shift;
	tr.setSelection(TextSelection.create(tr.doc, place(anchor), place(head)));
	return true;
}

/** Moves the selected blocks, list items or table rows past the one before or after them. */
function moveBlocks(state: EditorState, tr: Transaction, { $from, $to }: Lines, up: boolean) {
	let depth = $from.sharedDepth($to.pos);
	if ($from.node(depth).inlineContent) depth--;
	let first = $from.index(depth);
	let end = $to.indexAfter(depth);
	// The text of a list item takes its nested lists along, and a cell its row. A list, quote or
	// table that is selected as a whole moves itself.
	for (; depth > 0; depth--) {
		const { type, childCount } = $from.node(depth);
		const inRow = ['tableRow', 'tableCell', 'tableHeader'].includes(type.name);
		const inItem = type.name === 'listItem' && first === 0;
		if (!inRow && !inItem && (first > 0 || end < childCount)) break;
		first = $from.index(depth - 1);
		end = $to.indexAfter(depth - 1);
	}

	const parent = $from.node(depth);
	const starts = [$from.start(depth)];
	parent.forEach((node) => starts.push(starts[starts.length - 1] + node.nodeSize));
	const hidden = (index: number) => depth === 0 && isHidden(state, starts[index]);
	// A collapsed section moves with its heading.
	while (end < parent.childCount && hidden(end)) end++;
	let otherFirst = up ? first - 1 : end;
	if (otherFirst < 0 || otherFirst >= parent.childCount) return;
	while (up && otherFirst > 0 && hidden(otherFirst)) otherFirst--;
	let otherEnd = up ? first : end + 1;
	while (!up && otherEnd < parent.childCount && hidden(otherEnd)) otherEnd++;

	// The header stays the first row of its table.
	if (parent.type.name === 'table' && Math.min(first, otherFirst) === 0) {
		const cells = parent.child(0).children;
		if (cells.every((cell) => cell.type.name === 'tableHeader')) return;
	}
	// A list item must start with text.
	if (parent.type.name === 'listItem' && Math.min(first, otherFirst) === 0) return;

	// Moving the other block instead of the selected ones keeps the selection in place.
	const other = state.doc.slice(starts[otherFirst], starts[otherEnd]).content;
	tr.delete(starts[otherFirst], starts[otherEnd]);
	tr.insert(up ? starts[end] - other.size : starts[first], other);
}

/** Moves the line with the cursor, or all selected lines, up or down. */
export function moveLines(direction: 'up' | 'down'): Command {
	return (state, dispatch) => {
		const up = direction === 'up';
		const lines = selectedLines(state);
		const { $from, $to } = lines;
		const { tr, selection } = state;
		if (selection instanceof TextSelection && $to.pos !== selection.to)
			tr.setSelection(TextSelection.between($from, $to));
		if (!moveCode(tr, lines, up)) moveBlocks(state, tr, lines, up);
		if (tr.docChanged) dispatch?.(closeHistory(tr).scrollIntoView());
		// At the edge, the key must not move the cursor instead.
		return true;
	};
}
