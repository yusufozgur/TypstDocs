import { closeHistory, isHistoryTransaction } from '@tiptap/pm/history';
import { Mark } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection, type EditorState } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import type { Entry } from '#lib/typst/bibtex.js';
import { referenceTargets } from './caption-items.js';
import type { Section } from './extensions.js';

// Something to cite or refer to. The words are what the author can search for.
export type Choice = {
	name: 'citation' | 'crossReference';
	value: string;
	label: string;
	detail: string;
	words: string;
};
// An @ and the text after it, up to the cursor.
type Typed = { from: number; to: number; query: string };
// The author can keep an @ as text. The menu then stays closed for it.
type State = { typed: Typed | null; dismissed: number | null };

const menuKey = new PluginKey<State>('referenceMenu');
const limit = 50;

const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function shortAuthors(authors: string[]) {
	return authors.length > 2 ? authors[0] + ' et al.' : authors.join(' & ');
}

export function listChoices(entries: Entry[], sections: Section[]): Choice[] {
	return [
		...entries.map(({ key, authors, title, year }): Choice => {
			const source = [shortAuthors(authors), year].filter(Boolean).join(' ');
			return {
				name: 'citation',
				value: key,
				label: '@' + key,
				detail: [source, title].filter(Boolean).join(' · '),
				words: fold([key, ...authors, title, year].join(' '))
			};
		}),
		...sections.map(({ id, title, detail }): Choice => {
			// A query has no spaces, so "figure1" finds "Figure 1".
			const joined = detail === undefined ? '' : title.replace(' ', '');
			return {
				name: 'crossReference',
				value: id,
				label: title,
				detail: detail ?? 'Section',
				words: fold([joined, title, detail ?? 'section'].join(' '))
			};
		})
	];
}

// Finds the choices that contain the query. Those with a word that starts with it come first, and
// the ones that start with it themselves before them.
export function findChoices(choices: Choice[], query: string) {
	const sought = fold(query);
	const rank = (choice: Choice) => {
		// While the author types in a caption, its own text contains the query.
		const words = choice.words.replace('@' + sought, '');
		if (words.startsWith(sought)) return 0;
		const at = words.indexOf(sought);
		if (at < 0) return 3;
		return words.includes(' ' + sought) ? 1 : 2;
	};
	return choices
		.map((choice) => ({ choice, rank: rank(choice) }))
		.filter(({ rank }) => rank < 3)
		.sort((a, b) => a.rank - b.rank)
		.slice(0, limit)
		.map(({ choice }) => choice);
}

function find({ selection, schema }: EditorState): Typed | null {
	const { $from: start, empty, from } = selection;
	const { parent, parentOffset } = start;
	if (!(selection instanceof TextSelection) || !empty) return null;
	const { citation } = schema.nodes;
	if (!citation || !parent.canReplaceWith(start.index(), start.indexAfter(), citation)) return null;
	// An @ inside a word belongs to an email address.
	const match = /(?<![\p{L}\p{N}._%+-])@([^\s@\ufffc]*)$/u.exec(
		parent.textBetween(0, parentOffset, undefined, '\ufffc')
	);
	if (!match) return null;
	return { from: from - match[0].length, to: from, query: match[1] };
}

// Lists citations and cross-references while the author types a name after @, in the text of the
// page or in a caption.
export class ReferenceMenu {
	index = $state(0);
	view = $state.raw<EditorView>();
	private typed = $state.raw<Typed | null>(null);
	readonly shown: Choice[] = $derived.by(() =>
		this.typed ? findChoices(this.choices(), this.typed.query) : []
	);

	constructor(private readonly choices: () => Choice[]) {}

	// Where the @ is.
	get position() {
		return this.typed?.from ?? 0;
	}

	plugin() {
		return new Plugin<State>({
			key: menuKey,
			state: {
				init: () => ({ typed: null, dismissed: null }),
				apply(transaction, value, previous, state) {
					let { dismissed } = value;
					if (dismissed !== null) {
						const { deleted, pos } = transaction.mapping.mapResult(dismissed, 1);
						dismissed = deleted ? null : pos;
					}
					if (transaction.getMeta(menuKey))
						return { typed: null, dismissed: value.typed?.from ?? dismissed };
					if (!transaction.docChanged)
						return state.selection.eq(previous.selection) ? value : { typed: null, dismissed };
					// Only typing opens the menu, so that Enter and the arrow keys keep their meaning elsewhere.
					const other =
						isHistoryTransaction(transaction) || transaction.getMeta('uiEvent') !== undefined;
					const typed = other ? null : find(state);
					return { typed: typed?.from === dismissed ? null : typed, dismissed };
				}
			},
			view: (view) => {
				this.view = view;
				return { update: (view) => this.follow(view) };
			},
			props: {
				handleDOMEvents: {
					blur: () => {
						this.typed = null;
					}
				}
			}
		});
	}

	private follow(view: EditorView) {
		const typed = (view.editable && view.hasFocus() && menuKey.getState(view.state)?.typed) || null;
		if (typed?.from === this.typed?.from && typed?.query === this.typed?.query) return;
		this.typed = typed;
		this.index = 0;
	}

	// Answers a key while the menu is open. Returns whether it did.
	answer(event: KeyboardEvent) {
		const { view, shown } = this;
		if (!view || !shown.length || event.isComposing) return false;
		if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return false;
		if (event.key === 'ArrowDown') this.index = (this.index + 1) % shown.length;
		else if (event.key === 'ArrowUp') this.index = (this.index + shown.length - 1) % shown.length;
		else if (event.key === 'Enter' || event.key === 'Tab') this.accept(this.index);
		else if (event.key === 'Escape') view.dispatch(view.state.tr.setMeta(menuKey, true));
		else return false;
		return true;
	}

	// Replaces what was typed with the reference and puts the cursor after it. Undo brings the text
	// back.
	accept(index: number) {
		const { view, typed } = this;
		const choice = this.shown[index] as Choice | undefined;
		if (!view?.editable || !typed || !choice) return;
		const { state } = view;
		let marks = Mark.none;
		state.doc.nodesBetween(typed.from, typed.to, (node) => {
			if (node.isText) marks = node.marks;
		});
		const reference = state.schema.nodes[choice.name].create(
			{ [referenceTargets[choice.name]]: choice.value },
			null,
			marks
		);
		const tr = closeHistory(state.tr).replaceWith(typed.from, typed.to, reference);
		view.dispatch(tr.setSelection(TextSelection.create(tr.doc, typed.from + 1)).scrollIntoView());
		// Undo takes back what is typed next before it takes back the reference.
		view.dispatch(closeHistory(view.state.tr));
	}
}
