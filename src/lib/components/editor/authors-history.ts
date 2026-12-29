import type { LinkedText } from '#lib/document/typdoc.generated.js';
import type { Node } from '@tiptap/pm/model';
import type { EditorState, Transaction } from '@tiptap/pm/state';
import { Step, StepMap, StepResult } from '@tiptap/pm/transform';
import { joinTyping } from './typing-history.js';

// The names are stored outside the page's content. As steps, their changes still share the
// page's undo history.
class AuthorsStep extends Step {
	constructor(
		private readonly before: LinkedText[],
		readonly after: LinkedText[]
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

// Creates the transaction for an edit of the names.
export function changeAuthors(state: EditorState, before: LinkedText[], after: LinkedText[]) {
	return joinTyping(state, state.tr.step(new AuthorsStep(before, after)));
}

// Returns the names after a transaction that changes, undoes or redoes them.
export function changedAuthors(transaction: Transaction) {
	return transaction.steps.findLast((step) => step instanceof AuthorsStep)?.after;
}
