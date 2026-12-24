import { referenceable } from '#lib/document/academic.js';
import { Extension } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { Plugin, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { tableEditing } from '@tiptap/pm/tables';
import { highlightMatches } from './find.js';
import { preparePaste } from './clipboard.js';
import { structureShortcuts } from './structure-commands.js';
import { history, undo, redo } from '@tiptap/pm/history';

export function referenceTitle(node: Node) {
	if (node.type.name === 'heading') return node.textContent || 'Untitled section';
	if (node.type.name === 'figure') return String(node.attrs.caption || 'Figure');
	return 'Equation';
}

function referenceDecorations(doc: Node) {
	const titles = new Map<string, string>();
	const references: { pos: number; node: Node }[] = [];
	doc.descendants((node, pos) => {
		if (referenceable.includes(node.type.name))
			titles.set(String(node.attrs.id), referenceTitle(node));
		else if (node.type.name === 'crossReference') references.push({ pos, node });
	});
	return DecorationSet.create(
		doc,
		references.map(({ pos, node }) =>
			Decoration.node(pos, pos + node.nodeSize, {
				'data-reference-title':
					'[' + (titles.get(String(node.attrs.target)) ?? 'Missing reference') + ']'
			})
		)
	);
}

export const editing = Extension.create({
	name: 'editing',
	addProseMirrorPlugins() {
		return [
			history(),
			tableEditing(),
			highlightMatches(),
			new Plugin<DecorationSet>({
				state: {
					init: (_config, state) => referenceDecorations(state.doc),
					apply: (transaction, decorations) =>
						transaction.docChanged ? referenceDecorations(transaction.doc) : decorations
				},
				props: {
					decorations(state) {
						return this.getState(state);
					}
				}
			}),
			new Plugin({
				props: {
					transformPasted: (slice, view) => preparePaste(slice, view.state.doc)
				},
				appendTransaction(transactions, _old, state) {
					if (!transactions.some((tr) => tr.docChanged)) return null;
					const ids = new Set<string>();
					const tr = state.tr;
					state.doc.descendants((node, pos) => {
						if (!referenceable.includes(node.type.name)) return;
						let id = node.attrs.id as string;
						if (!id || ids.has(id)) {
							id = crypto.randomUUID();
							tr.setNodeMarkup(pos, undefined, { ...node.attrs, id });
						}
						ids.add(id);
					});
					return tr.docChanged ? tr : null;
				}
			})
		];
	},
	addKeyboardShortcuts() {
		const run = (command: typeof undo) => command(this.editor.state, this.editor.view.dispatch);
		const structure = structureShortcuts(this.editor);
		const exitTitle = () =>
			this.editor.commands.command(({ tr, state, dispatch }) => {
				const { $from } = state.selection;
				if (!this.editor.isEditable || $from.parent.type.name !== 'title') return false;
				const after = $from.after();
				if (dispatch) {
					if (tr.doc.nodeAt(after)?.type.name !== 'paragraph')
						tr.insert(after, state.schema.nodes.paragraph.create());
					tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView();
				}
				return true;
			});
		return {
			...structure,
			Enter: () => exitTitle() || structure.Enter(),
			'Shift-Enter': exitTitle,
			'Mod-z': () => run(undo),
			'Mod-Shift-z': () => run(redo),
			'Mod-y': () => run(redo)
		};
	}
});

export type Section = { id: string; level: number; title: string; position: number };

export const styles = [
	['bold', 'B'],
	['italic', 'I'],
	['superscript', 'x²'],
	['subscript', 'x₂']
] as const;
