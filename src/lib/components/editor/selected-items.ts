import { AllSelection, Plugin, TextSelection, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

// Browsers highlight only selected text. This marks the citations, equations, figures and other
// items in the selection, which draw their own content.
function selectedItems({ doc, selection }: EditorState) {
	const { from, to, empty } = selection;
	if (empty || !(selection instanceof TextSelection || selection instanceof AllSelection)) return;
	const items: Decoration[] = [];
	doc.nodesBetween(from, to, (node, position) => {
		const end = position + node.nodeSize;
		if (!node.isAtom || node.isText || node.type.name === 'hardBreak') return;
		if (position >= from && end <= to)
			items.push(Decoration.node(position, end, { class: 'in-selection' }));
		return false;
	});
	return DecorationSet.create(doc, items);
}

export function showSelectedItems() {
	return new Plugin({ props: { decorations: selectedItems } });
}
