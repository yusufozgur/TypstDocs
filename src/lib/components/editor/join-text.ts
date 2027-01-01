import type { Editor } from '@tiptap/core';
import { joinBackward, joinForward } from '@tiptap/pm/commands';
import { NodeSelection, Selection } from '@tiptap/pm/state';
import { copiedText } from './copied-text.js';
import { referenceNames } from './extensions.js';

// Joins a paragraph into the title or code block before it. These hold only text, so citations,
// equations and footnotes become the text that a copy of them shows. Otherwise they would be lost.
export function joinAsText(editor: Editor, forward: boolean) {
	const { state, view } = editor;
	const { doc, schema, tr } = state;
	const { $from, empty } = state.selection;
	if (!empty || !editor.isEditable || $from.depth !== 1) return false;
	if ($from.parentOffset !== (forward ? $from.parent.content.size : 0)) return false;
	const edge = forward ? $from.after() : $from.before();
	const { nodeBefore: target, nodeAfter: source } = doc.resolve(edge);
	if (!target?.content.size || !source?.isTextblock) return false;
	if (!['title', 'codeBlock'].includes(target.type.name)) return false;
	const nameOf = referenceNames(doc);
	source.forEach((node, offset) => {
		if (node.isText) return;
		const from = edge + 1 + offset;
		const copy = copiedText(doc, NodeSelection.create(doc, from), nameOf);
		const text = target.type.spec.code ? copy : copy.replace(/\s*\n\s*/g, ' ');
		const [start, end] = [from, from + node.nodeSize].map((place) => tr.mapping.map(place));
		if (text) tr.replaceWith(start, end, schema.text(text));
		else tr.delete(start, end);
	});
	if (!tr.docChanged) return false;
	// One transaction, so that a single undo brings everything back.
	return (forward ? joinForward : joinBackward)(state.apply(tr), (joined) => {
		for (const step of joined.steps) tr.step(step);
		tr.setSelection(Selection.fromJSON(tr.doc, joined.selection.toJSON()));
		view.dispatch(tr.scrollIntoView());
	});
}
