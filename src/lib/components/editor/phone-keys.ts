import { isAndroid } from '@tiptap/core';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';

const keys: Record<string, KeyboardEventInit> = {
	deleteContentBackward: { key: 'Backspace' },
	deleteContentForward: { key: 'Delete' },
	insertParagraph: { key: 'Enter' },
	insertLineBreak: { key: 'Enter', shiftKey: true }
};

// The selected equation, citation or other inline item that the cursor left at the last key.
const left = new WeakMap<EditorView, number>();

// Text typed while an item is selected goes after it. Phones do not name the key, but moving the
// cursor once they compose text would double the first letter at the end of a paragraph.
export function leaveItem(view: EditorView, event: KeyboardEvent) {
	left.delete(view);
	const { selection, doc, tr } = view.state;
	if (event.keyCode !== 229 || !isAndroid() || !view.editable || view.composing) return false;
	if (!(selection instanceof NodeSelection) || !selection.node.isInline) return false;
	view.dispatch(tr.setSelection(TextSelection.create(doc, selection.to)));
	left.set(view, selection.from);
	return false;
}

// If the key was Backspace or Delete after all, it deletes the item.
function deleteLeftItem(view: EditorView, event: InputEvent) {
	const position = left.get(view);
	left.delete(view);
	if (position === undefined || !/^deleteContent(Back|For)ward$/.test(event.inputType))
		return false;
	view.dispatch(view.state.tr.delete(position, position + 1).scrollIntoView());
	event.preventDefault();
	return true;
}

// The browser moves the cursor first and reports it a moment later.
function followCursor(view: EditorView) {
	const { focusNode, focusOffset, isCollapsed } = document.getSelection() ?? {};
	const { selection, doc, tr } = view.state;
	if (!focusNode || !isCollapsed || !view.dom.contains(focusNode)) return;
	if (!(selection instanceof TextSelection)) return;
	const cursor = doc.resolve(view.posAtDOM(focusNode, focusOffset!));
	if (cursor.parent.inlineContent && (!selection.empty || cursor.pos !== selection.from))
		view.dispatch(tr.setSelection(TextSelection.create(doc, cursor.pos)));
}

// Keyboards of Android phones often name no key, and ProseMirror leaves Enter to the browser there.
// The browser would then join and split blocks itself, which loses equations and whole lists. This
// answers as if the key had been pressed. Text that is still being composed belongs to the keyboard.
export function answerPhoneKey(view: EditorView, event: InputEvent) {
	if (deleteLeftItem(view, event)) return true;
	const key = keys[event.inputType];
	if (!key || !isAndroid() || !view.editable || !event.cancelable || view.composing) return false;
	followCursor(view);
	const press = new KeyboardEvent('keydown', { ...key, cancelable: true });
	if (!view.someProp('handleKeyDown', (handle) => handle(view, press))) return false;
	event.preventDefault();
	return true;
}
