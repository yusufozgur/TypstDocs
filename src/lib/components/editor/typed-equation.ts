import { closeHistory, isHistoryTransaction } from '@tiptap/pm/history';
import { Mark } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection, type EditorState } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { placeBlock } from './equation-layout.js';

// Text between dollar signs that can become an equation.
type Suggestion = { from: number; to: number; source: string; block: boolean };
// The author can hide a suggestion until the cursor leaves its text.
type State = { suggestion: Suggestion | null; hidden: boolean };

const suggestionKey = new PluginKey<State>('typedEquation');
// Stands for equations, citations and other items in the text, which an equation cannot contain.
const item = '\ufffc';
// The source of a block equation, or of an inline one. As in Markdown, spaces inside single dollar
// signs or a digit after them mean something else, such as "$5 and $6" or "$5-$6".
const between =
	/(?<!\$)(?:\$\$([^$\ufffc]*[^$\ufffc\s][^$\ufffc]*)\$\$|\$([^$\ufffc\s](?:[^$\ufffc]*[^$\ufffc\s])?)\$(?!\d))(?!\$)/;
const everyBetween = new RegExp(between.source, 'g');
const lastBetween = new RegExp(between.source + '$');

function marksBetween(state: EditorState, from: number, to: number) {
	let marks = Mark.none;
	state.doc.nodesBetween(from, to, (node) => {
		if (node.isText) for (const mark of node.marks) marks = mark.addToSet(marks);
	});
	return marks;
}

// Finds the text between dollar signs that the cursor is in or beside, or that is selected inside
// them.
function find(state: EditorState): Suggestion | null {
	const { selection } = state;
	const { $from, $to, empty } = selection;
	const { parent } = $from;
	if (!(selection instanceof TextSelection) || !parent.isTextblock || !$to.sameParent($from))
		return null;
	const read = (start: number, end: number) => parent.textBetween(start, end, undefined, item);
	let end = $to.parentOffset;
	if (!empty) {
		const opening = /\$*$/.exec(read(0, $from.parentOffset))![0];
		const closing = /^\$*/.exec(read(end, parent.content.size))![0];
		if (opening !== closing) return null;
		end += closing.length;
	}
	const text = read(0, parent.content.size);
	if (!text.includes('$')) return null;
	const around =
		empty &&
		[...text.matchAll(everyBetween)].find(
			({ index, 0: { length } }) => index <= end && end <= index + length
		);
	// A lone dollar sign before the equation, such as a price, can pair up with its first one.
	const match = around || lastBetween.exec(text.slice(0, end));
	if (!match) return null;
	const from = $from.start() + match.index;
	const to = from + match[0].length;
	const start = state.doc.resolve(from).index();
	const after = state.doc.resolve(to).indexAfter();
	if (!parent.canReplaceWith(start, after, state.schema.nodes.inlineEquation)) return null;
	const block = match[1] !== undefined;
	const source = (match[1] ?? match[2]).trim();
	return {
		from,
		to,
		source,
		// Lists and tables hold only inline equations. A block has no place for a comment.
		block:
			block &&
			!!placeBlock(state, from, to, source) &&
			!marksBetween(state, from, to).some(({ type }) => type.name === 'comment')
	};
}

export function suggestedEquation(state: EditorState) {
	const { suggestion, hidden } = suggestionKey.getState(state) ?? {};
	return (!hidden && suggestion) || undefined;
}

// Replaces the text with the equation and puts the cursor after it. Undo brings the text back.
export function acceptEquation(state: EditorState) {
	const suggestion = suggestedEquation(state);
	if (!suggestion) return null;
	const { from, to, source, block } = suggestion;
	const { inlineEquation, paragraph } = state.schema.nodes;
	if (!block) {
		const equation = inlineEquation.create({ source }, null, marksBetween(state, from, to));
		const tr = closeHistory(state.tr).replaceWith(from, to, equation);
		return tr.setSelection(TextSelection.create(tr.doc, from + 1));
	}
	const tr = placeBlock(state, from, to, source);
	if (!tr) return null;
	const after = tr.selection.to;
	if (tr.doc.nodeAt(after)?.type !== paragraph) tr.insert(after, paragraph.create());
	return closeHistory(tr).setSelection(TextSelection.create(tr.doc, after + 1));
}

// Accepts the suggestion without moving the page. Returns whether there was one.
export function convertEquation(view: EditorView) {
	const accepted = view.editable && acceptEquation(view.state);
	if (!accepted) return false;
	view.dispatch(accepted);
	// Undo takes back what is typed next before it takes back the equation.
	view.dispatch(closeHistory(view.state.tr));
	return true;
}

// Turns the inline equation beside the cursor back into its source, without the dollar sign that
// Backspace or Delete would remove. Typing the last dollar sign again offers the equation again.
export function openEquation(state: EditorState, backward: boolean) {
	const { $from, empty, from } = state.selection;
	const node = backward ? $from.nodeBefore : $from.nodeAfter;
	if (!empty || node?.type !== state.schema.nodes.inlineEquation) return null;
	// In math, a line break means the same as a space.
	const source = String(node.attrs.source)
		.trim()
		.replace(/\s*\n\s*/g, ' ');
	if (!source) return null;
	const start = backward ? from - node.nodeSize : from;
	const text = state.schema.text(backward ? '$' + source : source + '$', node.marks);
	const tr = closeHistory(state.tr).replaceWith(start, start + node.nodeSize, text);
	return tr.setSelection(TextSelection.create(tr.doc, backward ? start + text.nodeSize : start));
}

function answer(view: EditorView, event: KeyboardEvent) {
	if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey || !view.editable)
		return false;
	if (event.key === 'Backspace' || event.key === 'Delete') {
		const opened = openEquation(view.state, event.key === 'Backspace');
		if (opened) view.dispatch(opened.scrollIntoView());
		return !!opened;
	}
	if (!suggestedEquation(view.state)) return false;
	if (event.key === 'Escape') {
		view.dispatch(view.state.tr.setMeta(suggestionKey, 'dismiss'));
		return true;
	}
	return event.key === 'Tab' && convertEquation(view);
}

// Offers an equation while the cursor is at text between dollar signs. Also turns equations back
// into text.
export function suggestEquations() {
	return new Plugin<State>({
		key: suggestionKey,
		state: {
			init: () => ({ suggestion: null, hidden: false }),
			apply(transaction, value, previous, state) {
				const hide = !!transaction.getMeta(suggestionKey) || isHistoryTransaction(transaction);
				if (!hide && !transaction.docChanged && state.selection.eq(previous.selection))
					return value;
				const suggestion = find(state);
				const before = value.suggestion;
				const same =
					!!before &&
					before.block === suggestion?.block &&
					transaction.mapping.map(before.from) === suggestion.from;
				return { suggestion, hidden: !!suggestion && (hide || (value.hidden && same)) };
			}
		},
		props: { handleKeyDown: answer }
	});
}
