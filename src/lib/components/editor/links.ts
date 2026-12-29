import { getMarkRange } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import { NodeSelection, TextSelection, type EditorState, type Selection } from '@tiptap/pm/state';
import { isAddress } from '#lib/document/linked-text.js';

// The text is missing if the link also contains something else, such as an equation.
export type Link = { from: number; to: number; href: string; text?: string };

// Completes what an author typed as an address. Returns undefined if it cannot be one.
export function readAddress(text: string) {
	let address = text.trim();
	if (/^[^\s@/:]+@[^\s@/:]+\.[^\s@/:]+$/u.test(address)) address = 'mailto:' + address;
	else if (/^(?:localhost|[^\s/:@?#]+\.[^\s/:@?#]+)(?::\d+)?(?:[/?#]\S*)?$/iu.test(address))
		address = 'https://' + address;
	// Stored addresses start in lower case.
	address = address.replace(/^[a-z]+:/iu, (scheme) => scheme.toLowerCase());
	return isAddress(address) && URL.canParse(address) ? address : undefined;
}

// Finds the link around the cursor or the selected text.
export function linkAt(selection: Selection): Link | undefined {
	const { $from, from, to, empty } = selection;
	const type = $from.doc.type.schema.marks.link;
	if (selection instanceof NodeSelection || !$from.parent.isTextblock) return;
	const range = getMarkRange($from, type);
	if (!range || to > range.to || (empty && (from === range.from || from === range.to))) return;
	const mark = type.isInSet($from.doc.nodeAt(range.from)?.marks ?? []);
	if (!mark) return;
	let plain = true;
	$from.doc.nodesBetween(range.from, range.to, (node) => {
		if (node.isInline && !node.isText) plain = false;
	});
	return {
		...range,
		href: String(mark.attrs.href),
		...(plain && { text: $from.doc.textBetween(range.from, range.to) })
	};
}

// Describes a link that has no address yet. Only one without selected text needs a text.
export function newLink({ from, to, empty }: Selection): Link {
	return { from, to, href: '', ...(empty && { text: '' }) };
}

export function canLink({ selection, schema }: EditorState) {
	if (selection instanceof NodeSelection) return false;
	if (selection.empty) return selection.$from.parent.type.allowsMarkType(schema.marks.link);
	return selection.ranges.some(({ $from, $to }) => {
		let found = false;
		$from.doc.nodesBetween($from.pos, $to.pos, (node, _position, parent) => {
			found ||= node.isInline && !!parent?.type.allowsMarkType(schema.marks.link);
		});
		return found;
	});
}

// Links the selected text or changes the link at the cursor. Without either, it inserts the
// address, or the text given for it, as linked text.
export function setLink(state: EditorState, href: string, label = '') {
	const { selection, schema } = state;
	const tr = closeHistory(state.tr);
	const mark = schema.marks.link.create({ href });
	const link = linkAt(selection);
	if (link) return tr.addMark(link.from, link.to, mark);
	if (selection.empty) {
		const text = schema.text(
			label.trim() || href.replace(/^mailto:/, ''),
			mark.addToSet(selection.$from.marks())
		);
		return tr.replaceSelectionWith(text, false).scrollIntoView();
	}
	for (const { $from, $to } of selection.ranges) tr.addMark($from.pos, $to.pos, mark);
	return tr;
}

// Changes the text of the link at the cursor. What stays the same keeps its formatting and comments.
export function setLinkText(state: EditorState, text: string) {
	const { doc, schema, selection } = state;
	const tr = closeHistory(state.tr);
	const link = linkAt(selection);
	if (link?.text === undefined || !text.trim() || text === link.text) return tr;
	const old = link.text;
	const shorter = Math.min(old.length, text.length);
	let start = 0;
	while (start < shorter && old[start] === text[start]) start++;
	let end = 0;
	while (end < shorter - start && old.at(-1 - end) === text.at(-1 - end)) end++;
	const from = link.from + start;
	const to = link.to - end;
	const added = text.slice(start, text.length - end);
	const marks = doc.nodeAt(Math.max(link.from, from - 1))!.marks;
	if (added) tr.replaceWith(from, to, schema.text(added, marks));
	else tr.delete(from, to);
	// The cursor stays inside the link, unless that has only one character.
	const last = link.from + text.length;
	return tr.setSelection(TextSelection.create(tr.doc, last - 1, text.length > 1 ? last - 1 : last));
}

export function removeLink(state: EditorState) {
	const link = linkAt(state.selection);
	const tr = closeHistory(state.tr);
	return link ? tr.removeMark(link.from, link.to, state.schema.marks.link) : tr;
}
