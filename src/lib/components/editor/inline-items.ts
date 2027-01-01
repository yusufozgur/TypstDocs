import type { Node } from '@tiptap/pm/model';
import { NodeSelection, Selection, TextSelection } from '@tiptap/pm/state';
import { Decoration, type EditorView } from '@tiptap/pm/view';
import { enclosing } from './enclose.js';
import { answerPhoneKey, leaveItem } from './phone-keys.js';

// Browsers attach the cursor to the last text inside the item before it, which has another size or
// height. An invisible character after each equation, citation or other inline item gives the
// cursor text of the paragraph instead.
function cursorPlace() {
	const place = document.createElement('span');
	// This character has no width and, unlike a zero-width space, does not allow a line break.
	place.textContent = '\u2060';
	place.className = 'cursor-place';
	return place;
}

// Keyboards of phones count that character as text and may delete it instead of the letter after it.
// The browser would then delete the whole item. This deletes the letter before the cursor.
function keepItemBefore(view: EditorView, event: InputEvent) {
	if (event.inputType !== 'deleteContentBackward' || !view.editable) return false;
	const start = event.getTargetRanges()[0]?.startContainer;
	const element = start instanceof Element ? start : start?.parentElement;
	const { empty, from, $from } = view.state.selection;
	const text = $from.nodeBefore?.text;
	if (!element?.closest('.cursor-place') || !empty || !text) return false;
	const letter = [...new Intl.Segmenter().segment(text)].at(-1)!.segment;
	event.preventDefault();
	view.dispatch(view.state.tr.delete(from - letter.length, from).scrollIntoView());
	return true;
}

export function placeCursors(doc: Node) {
	const places: Decoration[] = [];
	doc.descendants((node, pos) => {
		if (node.isInline && node.isAtom && !node.isText && node.type.name !== 'hardBreak')
			places.push(Decoration.widget(pos + 1, cursorPlace, { side: -1, key: 'cursor-place' }));
	});
	return places;
}

// Text typed while a reference, citation or other inline item is selected goes after it. By default
// it would replace the item, which a tap on a touch screen selects easily. A selected figure or other
// block ignores it.
function keepSelectedItem(view: EditorView, event: Event) {
	const { selection, doc, tr } = view.state;
	if (!view.editable || !(selection instanceof NodeSelection)) return false;
	if (selection.node.isInline) {
		view.dispatch(tr.setSelection(TextSelection.create(doc, selection.to)));
		return false;
	}
	event.preventDefault();
	if (event.type !== 'compositionstart') return true;
	// Browsers compose text anyway. It goes to the text nearby.
	const text =
		Selection.findFrom(doc.resolve(selection.to), 1, true) ??
		Selection.findFrom(doc.resolve(selection.from), -1, true);
	if (text) view.dispatch(tr.setSelection(text));
	return false;
}

// How the page and the captions take keys beside equations, citations and other inline items.
export const itemEvents = {
	keydown: leaveItem,
	// Keyboards on a screen do not send a keypress.
	keypress: (view: EditorView, event: KeyboardEvent) =>
		enclosing.keypress(view, event) ||
		(!event.ctrlKey && !event.metaKey && keepSelectedItem(view, event)),
	compositionstart: keepSelectedItem,
	beforeinput: (view: EditorView, event: InputEvent) =>
		enclosing.beforeinput(view, event) ||
		answerPhoneKey(view, event) ||
		keepItemBefore(view, event) ||
		(event.inputType === 'insertText' && keepSelectedItem(view, event))
};

// Shows the names of the targets of cross-references.
export function targetDecorations(doc: Node, nameOf: (id: string) => string) {
	const decorations: Decoration[] = [];
	doc.descendants((node, position) => {
		if (node.type.name === 'crossReference')
			decorations.push(
				Decoration.node(position, position + node.nodeSize, {
					'data-reference-title': '[' + nameOf(String(node.attrs.target)) + ']'
				})
			);
	});
	return decorations;
}
