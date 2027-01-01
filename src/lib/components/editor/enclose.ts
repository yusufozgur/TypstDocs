import { closeHistory } from '@tiptap/pm/history';
import { TextSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';

const brackets: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
// Text between dollar signs can become an equation.
const pairs: Record<string, string> = { ...brackets, $: '$' };

// Puts selected text in brackets or dollar signs when the first one is typed, instead of replacing
// the text. The text stays selected.
function enclose(view: EditorView, event: Event, typed: string | null) {
	const { selection, doc, tr } = view.state;
	const { from, to, empty } = selection;
	if (!typed || !Object.hasOwn(pairs, typed) || !view.editable) return false;
	if (empty || !(selection instanceof TextSelection)) return false;
	const backward = selection.anchor > selection.head;
	closeHistory(tr).insertText(pairs[typed], to).insertText(typed, from);
	const [start, end] = [from + 1, to + 1];
	tr.setSelection(TextSelection.create(tr.doc, backward ? end : start, backward ? start : end));
	view.dispatch(tr);
	event.preventDefault();
	return doc !== view.state.doc;
}

// Keyboards on a screen send no keypress, and some keyboards need Ctrl and Alt for a bracket.
export const enclosing = {
	keypress: (view: EditorView, event: KeyboardEvent) =>
		!event.ctrlKey && !event.metaKey && enclose(view, event, event.key),
	beforeinput: (view: EditorView, event: InputEvent) =>
		event.inputType === 'insertText' && !event.isComposing && enclose(view, event, event.data)
};

// Replaces the selected text of a field. Unlike setRangeText, this keeps the browser's undo history.
export function insertInField(field: HTMLTextAreaElement, text: string) {
	field.focus();
	document.execCommand('insertText', false, text);
}

// Does the same with brackets in the source of an equation, where dollar signs have no place. Returns whether it changed the text.
export function encloseInField(event: InputEvent & { currentTarget: HTMLTextAreaElement }) {
	const field = event.currentTarget;
	const { selectionStart: start, selectionEnd: end, selectionDirection, value } = field;
	const typed = event.data ?? '';
	if (event.inputType !== 'insertText' || event.isComposing || field.readOnly) return false;
	if (start === end || !Object.hasOwn(brackets, typed)) return false;
	event.preventDefault();
	insertInField(field, typed + value.slice(start, end) + brackets[typed]);
	field.setSelectionRange(start + 1, end + 1, selectionDirection);
	return true;
}
