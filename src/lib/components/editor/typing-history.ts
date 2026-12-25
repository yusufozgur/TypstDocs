import type { EditorState, Transaction } from '@tiptap/pm/state';

const pause = 500;
let previous: Transaction | undefined;

// Makes continuous typing one undo step, for text that is stored outside the page's own text.
export function joinTyping(state: EditorState, transaction: Transaction) {
	if (previous?.doc === state.doc && transaction.time - previous.time < pause)
		transaction.setMeta('appendedTransaction', previous);
	previous = transaction;
	return transaction;
}
