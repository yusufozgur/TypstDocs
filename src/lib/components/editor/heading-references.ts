import type { Node } from '@tiptap/pm/model';
import { Plugin } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { isEmptyHeading } from '#lib/document/academic.js';
import { dragReference } from './drop-cursor.js';

type Refer = (id: string) => void;

function createButton(id: string, refer: Refer) {
	const button = document.createElement('button');
	button.type = 'button';
	// CSS draws the arrow, so that it is not part of the heading's text.
	button.className = 'heading-reference';
	button.title = 'Insert a reference to this section (click or drag into the text)';
	button.setAttribute('aria-label', 'Insert a reference to this section');
	button.draggable = true;
	button.addEventListener('dragstart', (event) => dragReference(event, id));
	button.addEventListener('click', () => refer(id));
	return button;
}

function decorate(doc: Node, refer: Refer) {
	const buttons: Decoration[] = [];
	doc.descendants((node, position) => {
		if (node.type.name !== 'heading' || isEmptyHeading(node)) return !node.isTextblock;
		const id = String(node.attrs.id);
		buttons.push(
			Decoration.widget(position + node.nodeSize - 1, () => createButton(id, refer), {
				key: 'reference ' + id,
				side: 1,
				ignoreSelection: true,
				stopEvent: () => true
			})
		);
		return false;
	});
	return DecorationSet.create(doc, buttons);
}

// Offers a reference to each section after its name, as figures do below their images.
export function offerHeadingReferences(refer: Refer) {
	return new Plugin<DecorationSet>({
		state: {
			init: (_config, state) => decorate(state.doc, refer),
			apply: (transaction, decorations) =>
				transaction.docChanged ? decorate(transaction.doc, refer) : decorations
		},
		props: {
			decorations(state) {
				return this.getState(state);
			}
		}
	});
}
