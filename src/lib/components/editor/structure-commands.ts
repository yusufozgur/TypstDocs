import type { Editor } from '@tiptap/core';
import { exitCode } from '@tiptap/pm/commands';
import { liftListItem, sinkListItem, splitListItem, wrapInList } from '@tiptap/pm/schema-list';
import {
	addColumnAfter,
	addRowAfter,
	deleteColumn,
	deleteRow,
	deleteTable,
	goToNextCell,
	toggleHeaderRow
} from '@tiptap/pm/tables';
import type { Command } from '@tiptap/pm/state';

export function run(editor: Editor, command: Command) {
	if (!editor.isEditable) return false;
	return command(editor.state, editor.view.dispatch, editor.view);
}

export function toggleList(editor: Editor, name: 'bulletList' | 'orderedList') {
	if (!editor.isEditable) return false;
	const { selection, schema } = editor.state;
	if (editor.isActive(name)) return run(editor, liftListItem(schema.nodes.listItem));
	const { $from, $to } = selection;
	for (let depth = $from.sharedDepth($to.pos); depth > 0; depth--) {
		const node = $from.node(depth);
		if (node.type === schema.nodes.bulletList || node.type === schema.nodes.orderedList) {
			const tr = editor.state.tr.setNodeMarkup($from.before(depth), schema.nodes[name]);
			editor.view.dispatch(tr.scrollIntoView());
			return true;
		}
	}
	return run(editor, wrapInList(schema.nodes[name]));
}

export const tableActions = {
	'Add row': addRowAfter,
	'Add column': addColumnAfter,
	'Delete row': deleteRow,
	'Delete column': deleteColumn,
	'Header row': toggleHeaderRow,
	'Delete table': deleteTable
};

export function insertTable(editor: Editor) {
	const { table, tableRow, tableHeader, tableCell } = editor.schema.nodes;
	const row = (type: typeof tableCell) =>
		tableRow.create(null, [type.createAndFill()!, type.createAndFill()!]);
	editor.commands.insertContent(table.create(null, [row(tableHeader), row(tableCell)]));
}

export function toggleCodeBlock(editor: Editor) {
	const { doc, selection } = editor.state;
	let hasInlineElements = false;
	// Block conversion in ProseMirror clears children the destination cannot contain.
	doc.nodesBetween(selection.$from.start(), selection.$to.end(), (node) => {
		if (node.isInline && !node.isText) hasInlineElements = true;
	});
	if (hasInlineElements) return;
	editor.chain().focus().toggleNode('codeBlock', 'paragraph').run();
}

export function structureShortcuts(editor: Editor) {
	const item = editor.schema.nodes.listItem;
	return {
		'Mod-Shift-7': () => toggleList(editor, 'orderedList'),
		'Mod-Shift-8': () => toggleList(editor, 'bulletList'),
		'Mod-Shift-9': () => editor.isEditable && editor.commands.toggleWrap('blockquote'),
		'Mod-Alt-0': () => editor.isEditable && editor.commands.setParagraph(),
		Enter: () => run(editor, splitListItem(item)),
		'Mod-Enter': () => run(editor, exitCode),
		Tab: () => run(editor, goToNextCell(1)) || run(editor, sinkListItem(item)),
		'Shift-Tab': () => run(editor, goToNextCell(-1)) || run(editor, liftListItem(item))
	};
}
