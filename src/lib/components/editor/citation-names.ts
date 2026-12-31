import type { Citation } from '#lib/document/linked-text.js';
import type { Node } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

// The short names of the authors by citation key, such as "Smith et al."
type Names = Record<string, string>;
type State = { names: Names; decorations: DecorationSet };

const namesKey = new PluginKey<State>('citationNames');

export function nameDecorations(doc: Node, names: Names) {
	const decorations: Decoration[] = [];
	doc.descendants((node, position) => {
		if (node.type.name !== 'citation') return;
		const { key, form, supplement } = node.attrs as Citation;
		if (form !== 'prose' || !Object.hasOwn(names, key)) return;
		const place = supplement.trim();
		const label = names[key] + (place && ' [' + place + ']');
		decorations.push(
			Decoration.node(position, position + node.nodeSize, {
				'data-authors': label,
				title: '@' + key
			})
		);
	});
	return decorations;
}

function decorate(doc: Node, names: Names): State {
	return { names, decorations: DecorationSet.create(doc, nameDecorations(doc, names)) };
}

// Shows the authors in prose citations. The export decides how the citation looks in the end.
export function showCitationNames() {
	return new Plugin<State>({
		key: namesKey,
		state: {
			init: (_config, state) => decorate(state.doc, {}),
			apply(transaction, value) {
				const names = transaction.getMeta(namesKey) as Names | undefined;
				if (!names && !transaction.docChanged) return value;
				return decorate(transaction.doc, names ?? value.names);
			}
		},
		props: { decorations: (state) => namesKey.getState(state)?.decorations }
	});
}

export function setCitationNames(state: EditorState, names: Names) {
	return state.tr.setMeta(namesKey, names);
}
