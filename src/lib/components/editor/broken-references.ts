import type { Node } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { lostName } from './lost-names.js';
import { isEmptyHeading, referenceable } from '#lib/document/academic.js';

// The citation keys that exist, or undefined while they are unknown.
type Keys = readonly string[] | undefined;
type State = { keys: Keys; decorations: DecorationSet };

const brokenKey = new PluginKey<State>('brokenReferences');
// The attribute that names what each kind of reference points to.
const targets: Record<string, string> = { citation: 'key', crossReference: 'target' };

// Finds the citations and cross-references that point to nothing.
export function findBroken(doc: Node, keys: Keys) {
	const ids = new Set<unknown>();
	const references: { node: Node; position: number }[] = [];
	doc.descendants((node, position) => {
		if (referenceable.includes(node.type.name)) {
			if (!isEmptyHeading(node)) ids.add(node.attrs.id);
		} else if (Object.hasOwn(targets, node.type.name)) references.push({ node, position });
	});
	const known = keys && new Set<unknown>(keys);
	return references.filter(({ node }) =>
		node.type.name === 'citation'
			? known && !known.has(node.attrs.key)
			: !ids.has(node.attrs.target)
	);
}

export function explainBroken(node: Node) {
	if (node.type.name === 'citation')
		return 'The BibTeX files of this manuscript have no entry “' + String(node.attrs.key) + '”.';
	const name = lostName(node.attrs.target);
	return name
		? 'This pointed to “' + name + '”, which is gone or empty.'
		: 'The section, figure, table or equation this pointed to is gone or empty.';
}

function decorate(doc: Node, keys: Keys): State {
	const decorations = findBroken(doc, keys).map(({ node, position }) =>
		Decoration.node(position, position + node.nodeSize, {
			class: 'broken-reference',
			title: explainBroken(node)
		})
	);
	return { keys, decorations: DecorationSet.create(doc, decorations) };
}

export function highlightBroken() {
	return new Plugin<State>({
		key: brokenKey,
		state: {
			init: (_config, state) => decorate(state.doc, undefined),
			apply(transaction, value) {
				const update = transaction.getMeta(brokenKey) as { keys: Keys } | undefined;
				if (!update && !transaction.docChanged) return value;
				return decorate(transaction.doc, update ? update.keys : value.keys);
			}
		},
		props: {
			decorations: (state) => brokenKey.getState(state)?.decorations
		}
	});
}

export function setCitationKeys(state: EditorState, keys: Keys) {
	return state.tr.setMeta(brokenKey, { keys });
}

// Points every reference that shares the target of this one to another target.
export function replaceTarget(state: EditorState, reference: Node, target: string) {
	const { tr, selection } = state;
	const name = targets[reference.type.name];
	state.doc.descendants((node, position) => {
		if (node.type === reference.type && node.attrs[name] === reference.attrs[name])
			tr.setNodeAttribute(position, name, target);
	});
	return tr.setSelection(selection.map(tr.doc, tr.mapping));
}
