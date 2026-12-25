import { getTextBetween } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { NodeSelection, type Selection } from '@tiptap/pm/state';

export type Counts = { words: number; characters: number; selected: boolean };

function countText(text: string, selected: boolean): Counts {
	return {
		words: text.match(/\S+/gu)?.length ?? 0,
		characters: Array.from(text).length,
		selected
	};
}

export function countDocument(doc: Node) {
	return countText(getTextBetween(doc, { from: 0, to: doc.content.size }), false);
}

// Counts the selected text, unless nothing or a single element is selected.
export function countSelection(doc: Node, selection: Selection) {
	if (selection.empty || selection instanceof NodeSelection) return;
	// A selection of table cells has one range for each cell.
	const text = selection.ranges.map(({ $from, $to }) =>
		getTextBetween(doc, { from: $from.pos, to: $to.pos })
	);
	return countText(text.join('\n\n'), true);
}
