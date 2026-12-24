import type { Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import { Fragment, Slice, type Node } from '@tiptap/pm/model';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import { dropPoint } from '@tiptap/pm/transform';
import { blocks, singletons } from '#lib/document/academic.js';
import { addPanel } from '#lib/document/panels.js';
import type { Panel } from '#lib/document/typdoc.generated.js';
import { listSections } from './extensions.js';

// The attribute that holds the value of each inline element.
const inlineValues: Record<string, string> = {
	citation: 'key',
	footnote: 'note',
	crossReference: 'target'
};

// Finds the block boundary nearest to a position, where the block can go.
function boundary(editor: Editor, position: number, block: Node) {
	return dropPoint(editor.state.doc, position, new Slice(Fragment.from(block), 0, 0));
}

function placeTitle(editor: Editor, near: number) {
	const title = editor.schema.nodes.title.create();
	const position = boundary(editor, near, title);
	if (position === null) return;
	const tr = editor.state.tr.insert(position, title);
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

// Inserting must not replace a selected element.
function leaveSelectedNode(editor: Editor) {
	const { selection, schema, tr } = editor.state;
	if (!(selection instanceof NodeSelection)) return;
	const after = selection.to;
	if (selection.node.isBlock) {
		editor.view.dispatch(tr.insert(after, schema.nodes.paragraph.create()));
		editor.commands.setTextSelection(after + 1);
	} else editor.commands.setTextSelection(after);
}

function insertInline(editor: Editor, name: string, value?: string) {
	const text = name === 'footnote' ? (value ?? prompt('Footnote')) : value;
	if (!text) return;
	editor
		.chain()
		.focus()
		.insertContent({ type: name, attrs: { [inlineValues[name]]: text } })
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
	editor.chain().focus().insertContent({ type: name, attrs }).run();
	editor.state.doc.forEach((node, position) => {
		if (node.type.name !== name || (!singletons.includes(name) && node.attrs.id !== id)) return;
		if (name === 'abstract') editor.commands.setTextSelection(position + 1);
		else editor.commands.setNodeSelection(position);
	});
}

// Inserts an element at the selection. The value is an image path, a citation key, the target of
// a cross-reference or the text of a footnote.
export function insertElement(editor: Editor, name: string, value?: string) {
	const { doc, selection } = editor.state;
	if (name === 'title') return placeTitle(editor, selection.from);
	if (name === 'bibliography') return placeReferences(editor, selection.to);
	if (name === 'crossReference' && !listSections(doc).some(({ id }) => id === value)) return;
	if (singletons.includes(name) && doc.children.some((node) => node.type.name === name)) return;
	leaveSelectedNode(editor);
	if (name === 'paragraph') editor.chain().focus().setParagraph().run();
	else if (name === 'h1' || name === 'h2' || name === 'h3')
		editor
			.chain()
			.focus()
			.setHeading({ level: Number(name[1]) as 1 | 2 | 3 })
			.run();
	else if (name === 'inlineEquation') {
		if (!editor.chain().focus().insertContent({ type: name }).run()) return;
		const position = editor.state.selection.from - 1;
		if (editor.state.doc.nodeAt(position)?.type.name === name)
			editor.commands.setNodeSelection(position);
	} else if (Object.hasOwn(inlineValues, name)) insertInline(editor, name, value);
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

function dropBibliography(editor: Editor, event: DragEvent, file: string, near?: number) {
	const block = blockAt(editor, event, 'bibliography');
	if (block)
		editor.view.dispatch(
			closeHistory(editor.state.tr).setNodeMarkup(block.position, undefined, { files: [file] })
		);
	else if (near !== undefined) placeReferences(editor, near, [file]);
	editor.view.focus();
}

// Adds the image to the row it was dropped on, or to the last one.
function dropOnFigure(editor: Editor, event: DragEvent, image: string) {
	const figure = blockAt(editor, event, 'figure');
	if (!figure) return false;
	const { dom, position, node } = figure;
	const rows = [...dom.querySelectorAll('.panels')];
	const row = (event.target as Element).closest('.panels');
	const index = row ? rows.indexOf(row) : Math.max(0, rows.length - 1);
	const panels = addPanel(node.attrs.panels as Panel[], image, index);
	const tr = editor.state.tr.setNodeMarkup(position, undefined, { ...node.attrs, panels });
	editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, position)));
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
	const near = editor.view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
	if (file && /\.bib$/i.test(file)) {
		dropBibliography(editor, event, relative(file), near);
		return true;
	}
	if (file && dropOnFigure(editor, event, relative(file))) return true;
	if (near !== undefined) {
		if (kind === 'title') placeTitle(editor, near);
		else if (kind === 'bibliography') placeReferences(editor, near);
		if (kind === 'title' || kind === 'bibliography') return true;
		editor.commands.setTextSelection(near);
	}
	if (file) insert('figure', relative(file));
	else if (cite) insert('citation', cite);
	else if (target) insert('crossReference', target);
	else if (kind) insert(kind);
	return true;
}
