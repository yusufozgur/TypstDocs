import { referenceable } from '#lib/document/academic.js';
import { Extension } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import { tableEditing } from '@tiptap/pm/tables';
import { preparePaste } from './clipboard.js';
import { structureShortcuts } from './structure-commands.js';
import { history, undo, redo } from '@tiptap/pm/history';

export const editing = Extension.create({
	name: 'editing',
	addProseMirrorPlugins() {
		return [
			history(),
			tableEditing(),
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
		return {
			...structureShortcuts(this.editor),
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
