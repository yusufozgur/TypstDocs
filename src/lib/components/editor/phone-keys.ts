import { isAndroid } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';

const keys: Record<string, KeyboardEventInit> = {
	deleteContentBackward: { key: 'Backspace' },
	deleteContentForward: { key: 'Delete' },
	insertParagraph: { key: 'Enter' },
	insertLineBreak: { key: 'Enter', shiftKey: true }
};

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
	const key = keys[event.inputType];
	if (!key || !isAndroid() || !view.editable || !event.cancelable || view.composing) return false;
	followCursor(view);
	const press = new KeyboardEvent('keydown', { ...key, cancelable: true });
	if (!view.someProp('handleKeyDown', (handle) => handle(view, press))) return false;
	event.preventDefault();
	return true;
}
