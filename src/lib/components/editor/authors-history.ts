import type { Node } from '@tiptap/pm/model';
import type { EditorState, Transaction } from '@tiptap/pm/state';
import { Step, StepMap, StepResult } from '@tiptap/pm/transform';

// The names are stored outside the page's content. As steps, their changes still share the
// page's undo history.
class AuthorsStep extends Step {
	constructor(
		private readonly before: string,
		readonly after: string
	) {
		super();
	}
	apply(doc: Node) {
		return StepResult.ok(doc);
	}
	getMap() {
		return StepMap.empty;
	}
	invert() {
		return new AuthorsStep(this.after, this.before);
	}
	map() {
		return this;
	}
	merge(other: Step) {
		return other instanceof AuthorsStep ? new AuthorsStep(this.before, other.after) : null;
	}
	toJSON() {
		return { stepType: 'authors', before: this.before, after: this.after };
	}
}

const pause = 500;
let previous: { transaction: Transaction; state: EditorState } | undefined;

// Creates the transaction for an edit of the names. Continuous typing is one undo step.
export function changeAuthors(state: EditorState, before: string, after: string) {
	const transaction = state.tr.step(new AuthorsStep(before, after));
	if (previous?.state.doc === state.doc && transaction.time - previous.transaction.time < pause)
		transaction.setMeta('appendedTransaction', previous.transaction);
	previous = { transaction, state };
	return transaction;
}

// Returns the names after a transaction that changes, undoes or redoes them.
export function changedAuthors(transaction: Transaction) {
	return transaction.steps.findLast((step) => step instanceof AuthorsStep)?.after;
}
