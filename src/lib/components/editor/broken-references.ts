import type { Node } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { lostName } from './lost-names.js';
import { listReferences, referenceTargets, retargetCaption } from './caption-items.js';
import { isEmptyHeading, referenceable } from '#lib/document/academic.js';

// The citation keys that exist, or undefined while they are unknown.
type Keys = readonly string[] | undefined;
type State = { keys: Keys; decorations: DecorationSet };

const brokenKey = new PluginKey<State>('brokenReferences');
// Lists the ids that cross-references can point to.
export function listTargetIds(doc: Node): ReadonlySet<unknown> {
	const ids = new Set<unknown>();
	doc.descendants((node) => {
		if (referenceable.includes(node.type.name) && !isEmptyHeading(node)) ids.add(node.attrs.id);
	});
	return ids;
}

// Finds the citations and cross-references that point to nothing. A caption is a document of its
// own, whose cross-references point to the manuscript.
export function findBroken(doc: Node, keys: Keys, ids = listTargetIds(doc)) {
	const known = keys && new Set<unknown>(keys);
	return listReferences(doc).filter(({ node }) =>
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

export function brokenDecorations(doc: Node, keys: Keys, ids?: ReadonlySet<unknown>) {
	return findBroken(doc, keys, ids)
		.filter(({ caption }) => !caption)
		.map(({ node, position }) =>
			Decoration.node(position, position + node.nodeSize, {
				class: 'broken-reference',
				title: explainBroken(node)
			})
		);
}

function decorate(doc: Node, keys: Keys): State {
	return { keys, decorations: DecorationSet.create(doc, brokenDecorations(doc, keys)) };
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
	const kind = reference.type.name;
	const name = referenceTargets[kind];
	state.doc.descendants((node, position) => {
		if (node.type.name === kind && node.attrs[name] === reference.attrs[name])
			tr.setNodeAttribute(position, name, target);
		const caption = retargetCaption(node, (other, old) =>
			other === kind && old === reference.attrs[name] ? target : undefined
		);
		if (caption) tr.setNodeAttribute(position, 'caption', caption);
	});
	return tr.setSelection(selection.map(tr.doc, tr.mapping));
}
