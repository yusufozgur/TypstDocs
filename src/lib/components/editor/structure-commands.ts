import type { Editor } from '@tiptap/core';
import { exitCode, joinTextblockBackward } from '@tiptap/pm/commands';
import { closeHistory } from '@tiptap/pm/history';
import { liftListItem, sinkListItem, splitListItem, wrapInList } from '@tiptap/pm/schema-list';
import {
	addColumnAfter,
	addRowAfter,
	deleteColumn,
	deleteRow,
	deleteTable,
	goToNextCell,
	isInTable,
	toggleHeaderRow
} from '@tiptap/pm/tables';
import { NodeSelection, Selection, TextSelection, type Command } from '@tiptap/pm/state';
import { addAfterTable, leaveSelection } from './insertion.js';
import { joinAsText } from './join-text.js';
import { suggestedEquation } from './typed-equation.js';
import { moveLines } from './move-lines.js';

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

/** Moves a list item out like Enter does, then joins its line to the end of the list above. */
const backspaceInList: Command = (state, dispatch, view) => {
	const { $from, empty } = state.selection;
	const { bulletList, orderedList, listItem, paragraph } = state.schema.nodes;
	if (!empty || $from.parentOffset > 0 || $from.parent.type !== paragraph) return false;
	if ($from.node(-1).type === listItem && $from.index(-1) === 0)
		return liftListItem(listItem)(state, dispatch);
	// By default, ProseMirror would turn the line into a list item again.
	const before = state.doc.resolve($from.before()).nodeBefore?.type;
	return (
		(before === bulletList || before === orderedList) &&
		joinTextblockBackward(state, dispatch, view)
	);
};

/** Moves the cursor behind a top-level block that ends at this position. Adds a line if it is the last. */
export function continueAfter(end: number): Command {
	return (state, dispatch, view) => {
		const tr = state.tr;
		if (end < state.doc.content.size || (view && !view.editable))
			tr.setSelection(Selection.near(state.doc.resolve(end)));
		else {
			closeHistory(tr).insert(end, state.schema.nodes.paragraph.create());
			tr.setSelection(TextSelection.create(tr.doc, end + 1));
		}
		dispatch?.(tr.scrollIntoView());
		return true;
	};
}

/** Adds a line after a last block that offers no other way to continue below it. */
function leaveLastBlock(key: 'Tab' | 'ArrowRight' | 'ArrowDown'): Command {
	return (state, dispatch, view) => {
		const { doc, selection } = state;
		const { $from, empty } = selection;
		const end = doc.content.size;
		const leave = continueAfter(end);
		if (selection instanceof NodeSelection)
			return $from.depth === 0 && selection.to === end && leave(state, dispatch, view);
		const last = doc.lastChild;
		if (key === 'Tab' || !empty || !last || !$from.depth || $from.after(1) !== end) return false;
		if (!['abstract', 'blockquote', 'codeBlock', 'table'].includes(last.type.name)) return false;
		if (key === 'ArrowRight')
			return $from.pos === Selection.atEnd(doc).to && leave(state, dispatch, view);
		for (let depth = 1; depth < $from.depth; depth++) {
			const node = $from.node(depth);
			// Every cell of the last row is at the bottom.
			if (node.type.name !== 'tableRow' && $from.index(depth) < node.childCount - 1) return false;
		}
		return !!view?.endOfTextblock('down') && leave(state, dispatch, view);
	};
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
	const added = table.create(null, [row(tableHeader), row(tableCell)]);
	if (addAfterTable(editor, added)) return;
	leaveSelection(editor);
	editor.commands.insertContent(added);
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

// Keeps the cursor in the text, where the browser would move it to the next field on the page. Adds a
// row after the last table cell, and a tab to code. Typst shows a tab in other text as a space.
function stayInText(editor: Editor) {
	const { selection, tr } = editor.state;
	// Tab also accepts a suggested equation.
	if (!editor.isEditable || suggestedEquation(editor.state)) return false;
	if (isInTable(editor.state)) return run(editor, addRowAfter) && run(editor, goToNextCell(1));
	if (selection.$from.parent.type.spec.code)
		editor.view.dispatch(tr.insertText('\t').scrollIntoView());
	return true;
}

export function structureShortcuts(editor: Editor) {
	const item = editor.schema.nodes.listItem;
	const backspace = () => joinAsText(editor, false) || run(editor, backspaceInList);
	return {
		Backspace: backspace,
		'Mod-Backspace': backspace,
		'Shift-Backspace': backspace,
		Delete: () => joinAsText(editor, true),
		'Mod-Shift-7': () => toggleList(editor, 'orderedList'),
		'Mod-Shift-8': () => toggleList(editor, 'bulletList'),
		'Mod-Shift-9': () => editor.isEditable && editor.commands.toggleWrap('blockquote'),
		'Mod-Alt-0': () => editor.isEditable && editor.commands.setParagraph(),
		Enter: () => run(editor, splitListItem(item)),
		'Mod-Enter': () => run(editor, exitCode),
		ArrowRight: () => run(editor, leaveLastBlock('ArrowRight')),
		ArrowDown: () => run(editor, leaveLastBlock('ArrowDown')),
		'Alt-ArrowUp': () => run(editor, moveLines('up')),
		'Alt-ArrowDown': () => run(editor, moveLines('down')),
		Tab: () =>
			run(editor, goToNextCell(1)) ||
			run(editor, sinkListItem(item)) ||
			run(editor, leaveLastBlock('Tab')) ||
			stayInText(editor),
		'Shift-Tab': () =>
			run(editor, goToNextCell(-1)) || run(editor, liftListItem(item)) || editor.isEditable
	};
}
