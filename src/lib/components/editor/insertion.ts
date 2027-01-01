import type { Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import { Fragment, Slice, type Node } from '@tiptap/pm/model';
import { NodeSelection, Selection, TextSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { dropPoint } from '@tiptap/pm/transform';
import { blocks, singletons } from '#lib/document/academic.js';
import { plainText } from '#lib/document/linked-text.js';
import { addPanel, panelRows, placePanel, removePanel } from '#lib/document/panels.js';
import type { CaptionText, Panel } from '#lib/document/typdoc.generated.js';
import {
	draggedBlock,
	draggedPanel,
	emptyLine,
	nearestBoundary,
	panelPlace,
	textKinds
} from './drop-cursor.js';
import { listSections } from './extensions.js';
import { isReferenced, referenceTargets } from './caption-items.js';

// Finds the block boundary nearest to a position, where the block can go.
function boundary(editor: Editor, position: number, block: Node) {
	return dropPoint(editor.state.doc, position, new Slice(Fragment.from(block), 0, 0));
}

// Adds an empty title, heading or paragraph and puts the cursor in it. It replaces the content up
// to the end, if there is one.
function placeText(editor: Editor, near: number, name: string, end?: number) {
	const { nodes } = editor.schema;
	const block = /^h\d$/.test(name)
		? nodes.heading.create({ level: Number(name[1]) })
		: nodes[name].create();
	const position = boundary(editor, near, block);
	if (position === null) return;
	const tr = closeHistory(editor.state.tr).replaceWith(position, end ?? position, block);
	tr.setSelection(TextSelection.create(tr.doc, position + 1));
	editor.view.dispatch(tr.scrollIntoView());
	editor.view.focus();
}

function placeReferences(editor: Editor, near: number, files: string[] = []) {
	const references = editor.schema.nodes.bibliography.create({ files });
	const position = boundary(editor, near, references);
	if (position === null) return;
	const tr = closeHistory(editor.state.tr).insert(position, references);
	tr.setSelection(NodeSelection.create(tr.doc, position));
	editor.view.dispatch(tr.scrollIntoView());
	editor.view.focus();
}

// Inserting must not replace a selected element or selected text.
export function leaveSelection(editor: Editor) {
	const { selection, schema, tr } = editor.state;
	if (selection.empty) return;
	if (!(selection instanceof NodeSelection)) {
		editor.view.dispatch(tr.setSelection(Selection.near(selection.$to, -1)));
		return;
	}
	const after = selection.to;
	if (selection.node.isBlock) {
		editor.view.dispatch(tr.insert(after, schema.nodes.paragraph.create()));
		editor.commands.setTextSelection(after + 1);
	} else editor.commands.setTextSelection(after);
}

// The end of the table with the selection. Table cells cannot hold blocks, which would split it.
function tableEnd({ $from }: Selection) {
	for (let depth = $from.depth; depth > 0; depth--)
		if ($from.node(depth).type.name === 'table') return $from.after(depth);
}

// Adds blocks below the table with the cursor. Returns false if the cursor is elsewhere.
export function addAfterTable(
	{ state, view }: Pick<Editor, 'state' | 'view'>,
	blocks: Node | Fragment
) {
	const end = tableEnd(state.selection);
	if (end === undefined) return false;
	const tr = closeHistory(state.tr).insert(end, blocks);
	tr.setSelection(Selection.near(tr.doc.resolve(end)));
	view.dispatch(tr.scrollIntoView());
	return true;
}

// Puts pasted figures, lists and other blocks below the table with the cursor. Text and cells go
// into the table.
export function pasteAfterTable(view: EditorView, slice: Slice) {
	const { doc } = view.state;
	const blocks = slice.content.content;
	const fits = blocks.every(({ type }) => type.name === 'paragraph');
	const text = blocks.length === 1 && blocks[0].isTextblock && slice.openStart && slice.openEnd;
	if (fits || text || !doc.type.validContent(slice.content)) return false;
	return addAfterTable({ state: view.state, view }, slice.content);
}

function insertInline(editor: Editor, name: string, value?: string) {
	if (!value) return;
	editor
		.chain()
		.focus()
		.insertContent({ type: name, attrs: { [referenceTargets[name]]: value } })
		.run();
}

function insertBlock(editor: Editor, name: string, value?: string) {
	const id = crypto.randomUUID();
	const attrs =
		name === 'figure'
			? { id, panels: value ? addPanel([], value) : [] }
			: name === 'equation'
				? { id }
				: {};
	const block = editor.schema.nodes[name].createAndFill(attrs);
	if (!block) return;
	if (addAfterTable(editor, block)) editor.view.focus();
	else editor.chain().focus().insertContent({ type: name, attrs }).run();
	editor.state.doc.forEach((node, position) => {
		if (node.type.name !== name || (!singletons.includes(name) && node.attrs.id !== id)) return;
		if (name === 'abstract') editor.commands.setTextSelection(position + 1);
		else editor.commands.setNodeSelection(position);
	});
}

// Inserts an element at the selection. The value is an image path, a citation key or the target
// of a cross-reference.
export function insertElement(editor: Editor, name: string, value?: string) {
	const { doc, selection } = editor.state;
	if (name === 'title') return placeText(editor, selection.from, name);
	if (name === 'bibliography') return placeReferences(editor, selection.to);
	if (name === 'crossReference' && !listSections(doc).some(({ id }) => id === value)) return;
	if (singletons.includes(name) && doc.children.some((node) => node.type.name === name)) return;
	// These change the blocks of the selected text.
	const changes = /^(paragraph|h\d)$/.test(name);
	if (!changes || editor.state.selection instanceof NodeSelection) leaveSelection(editor);
	if (name === 'paragraph') editor.chain().focus().setParagraph().run();
	else if (name === 'h1' || name === 'h2' || name === 'h3')
		editor
			.chain()
			.focus()
			.setHeading({ level: Number(name[1]) as 1 | 2 | 3 })
			.run();
	else if (name === 'inlineEquation' || name === 'footnote') {
		if (!editor.chain().focus().insertContent({ type: name }).run()) return;
		const position = editor.state.selection.from - 1;
		if (editor.state.doc.nodeAt(position)?.type.name === name)
			editor.commands.setNodeSelection(position);
	} else if (Object.hasOwn(referenceTargets, name)) insertInline(editor, name, value);
	else if (Object.hasOwn(blocks, name)) insertBlock(editor, name, value);
}

// Finds the block of this type that the event hit.
function blockAt(editor: Editor, event: DragEvent, name: string) {
	if (!(event.target instanceof Element)) return;
	const dom = event.target.closest('[data-kind="' + name + '"]');
	if (!dom) return;
	const position = editor.view.posAtDOM(dom, 0);
	const node = editor.state.doc.nodeAt(position);
	return node?.type.name === name ? { dom, position, node } : undefined;
}

function dropBibliography(editor: Editor, event: DragEvent, file: string) {
	const block = blockAt(editor, event, 'bibliography');
	if (block)
		editor.view.dispatch(
			closeHistory(editor.state.tr).setNodeMarkup(block.position, undefined, { files: [file] })
		);
	else placeReferences(editor, nearestBoundary(editor.view, event.clientY).position, [file]);
	editor.view.focus();
}

// Where images go: into a row of the figure at the position, or into a new figure near it.
export type ImagePlace = { position: number; row?: number };

// Finds the row that an event hit, or the last one of the figure.
function figureRow(editor: Editor, event: DragEvent): ImagePlace | undefined {
	const figure = blockAt(editor, event, 'figure');
	if (!figure) return;
	const rows = [...figure.dom.querySelectorAll('.panels')];
	const row = (event.target as Element).closest('.panels');
	return {
		position: figure.position,
		row: row ? rows.indexOf(row) : Math.max(0, rows.length - 1)
	};
}

function addToFigure(editor: Editor, { position, row }: ImagePlace, images: string[]) {
	const node = editor.state.doc.nodeAt(position);
	if (row === undefined || node?.type.name !== 'figure') return false;
	const panels = images.reduce(
		(added, image) => addPanel(added, image, row),
		node.attrs.panels as Panel[]
	);
	const tr = closeHistory(editor.state.tr);
	tr.setNodeMarkup(position, undefined, { ...node.attrs, panels });
	editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, position)));
	return true;
}

// Finds the place for images from another program: where they were dropped, or at the selection.
export function imagePlace(editor: Editor, event?: DragEvent): ImagePlace {
	if (event)
		return (
			figureRow(editor, event) ?? {
				position: nearestBoundary(editor.view, event.clientY).position
			}
		);
	const { selection } = editor.state;
	if (!(selection instanceof NodeSelection)) return { position: selection.from };
	if (selection.node.type.name !== 'figure') return { position: selection.to };
	const rows = panelRows(selection.node.attrs.panels as Panel[]);
	return { position: selection.from, row: Math.max(0, rows.length - 1) };
}

// Adds images to their figure, or puts them side by side in a new one. After a paste, the cursor
// goes below the figure, so that the next paste adds another figure there.
export function placeImages(editor: Editor, images: string[], place: ImagePlace, pasted: boolean) {
	if (addToFigure(editor, place, images)) return;
	const { figure, paragraph } = editor.schema.nodes;
	const panels = images.reduce<Panel[]>((added, image) => addPanel(added, image, 0), []);
	const block = figure.create({ id: crypto.randomUUID(), panels });
	const position = boundary(editor, place.position, block) ?? editor.state.doc.content.size;
	const after = position + block.nodeSize;
	const tr = closeHistory(editor.state.tr).insert(position, block);
	if (!pasted) tr.setSelection(NodeSelection.create(tr.doc, position));
	else if (tr.selection.from < after) {
		if (!tr.doc.nodeAt(after)?.isTextblock) tr.insert(after, paragraph.create());
		tr.setSelection(TextSelection.create(tr.doc, after + 1));
	}
	editor.view.dispatch(tr.scrollIntoView());
	editor.view.focus();
}

// ProseMirror records the dragged node only if it was not selected.
function dragSource({ view, state }: Editor) {
	return (view.dragging as { node?: NodeSelection } | null)?.node ?? state.selection;
}

// Moves or copies an image to where it was dropped on a figure. Dropped elsewhere, it takes its
// whole figure along.
export function dropPanel(editor: Editor, event: DragEvent, move: boolean) {
	const { state, view } = editor;
	const index = draggedPanel(view);
	const target = blockAt(editor, event, 'figure');
	if (index === undefined || !target) return false;
	event.preventDefault();
	const { from } = dragSource(editor);
	const figure = state.doc.nodeAt(from);
	const panels = figure?.attrs.panels as Panel[] | undefined;
	if (figure?.type.name !== 'figure' || !panels?.[index]) return true;
	const { place } = panelPlace(target.dom, event);
	const own = from === target.position;
	const before = target.node.attrs.panels as Panel[];
	const after = placePanel(before, panels[index], place, own && move ? index : undefined);
	if (JSON.stringify(after) === JSON.stringify(before)) return true;
	const tr = closeHistory(state.tr);
	let { position } = target;
	tr.setNodeMarkup(position, undefined, { ...target.node.attrs, panels: after });
	if (move && !own) {
		const rest = removePanel(panels, index);
		const { id, caption } = figure.attrs;
		// An empty figure stays if removing it would lose its caption or break a reference.
		if (rest.length || plainText(caption as CaptionText).trim() || isReferenced(state.doc, id))
			tr.setNodeMarkup(from, undefined, { ...figure.attrs, panels: rest });
		else {
			tr.delete(from, from + figure.nodeSize);
			if (from < position) position -= figure.nodeSize;
		}
	}
	tr.setSelection(NodeSelection.create(tr.doc, position));
	view.focus();
	view.dispatch(tr.setMeta('uiEvent', 'drop'));
	return true;
}

// Moves or copies a block of the manuscript to the boundary nearest to the pointer.
export function dropBlock(editor: Editor, event: DragEvent, slice: Slice, move: boolean) {
	const { state, view } = editor;
	const block = draggedBlock(state.doc, slice);
	if (!view.dragging || !block) return false;
	event.preventDefault();
	const { position } = nearestBoundary(view, event.clientY);
	const tr = closeHistory(state.tr);
	if (move) {
		const source = dragSource(editor);
		if (position === source.from || position === source.to) return true;
		source.replace(tr);
	}
	const target = tr.mapping.map(position);
	tr.insert(target, block);
	if (NodeSelection.isSelectable(block)) tr.setSelection(NodeSelection.create(tr.doc, target));
	view.focus();
	view.dispatch(tr.setMeta('uiEvent', 'drop'));
	return true;
}

// Handles files, elements and references dragged from the side panes. Returns whether the event
// carried any of them. The callbacks insert at the selection and make paths manuscript-relative.
export function dropElement(
	editor: Editor,
	event: DragEvent,
	insert: (name: string, value?: string) => void,
	relative: (path: string) => string
) {
	const read = (type: string) => event.dataTransfer?.getData('application/x-typstdocs-' + type);
	const file = read('file');
	const kind = read('kind');
	const cite = read('cite');
	const target = read('ref');
	if (!file && !kind && !cite && !target) return false;
	event.preventDefault();
	if (file && /\.bib$/i.test(file)) {
		dropBibliography(editor, event, relative(file));
		return true;
	}
	const figure = file && figureRow(editor, event);
	if (figure && addToFigure(editor, figure, [relative(file)])) return true;
	if (textKinds.includes(kind ?? '')) {
		const empty = emptyLine(editor.view, event.clientY);
		if (empty) placeText(editor, empty.from, kind!, empty.to);
		else placeText(editor, nearestBoundary(editor.view, event.clientY).position, kind!);
		return true;
	}
	if (kind === 'bibliography') {
		placeReferences(editor, nearestBoundary(editor.view, event.clientY).position);
		return true;
	}
	const near = editor.view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
	if (near !== undefined) editor.commands.setTextSelection(near);
	if (file) insert('figure', relative(file));
	else if (cite) insert('citation', cite);
	else if (target) insert('crossReference', target);
	else if (kind) insert(kind);
	return true;
}
