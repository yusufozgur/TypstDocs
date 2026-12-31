import { dropCursor } from '@tiptap/pm/dropcursor';
import type { Node as ProseMirrorNode, Slice } from '@tiptap/pm/model';
import { Plugin } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import type { PanelPlace } from '#lib/document/panels.js';

// Browsers reveal only the types of dragged data until the drop, so this type marks the
// elements that go between blocks instead of into the text.
const betweenBlocks = 'application/x-typstdocs-between';
// Marks the ones that also take the place of an empty line.
const intoEmptyLines = 'application/x-typstdocs-text';
export const textKinds = ['title', 'h1', 'h2', 'h3', 'paragraph'];

export function dragElement(event: DragEvent, kind: string) {
	event.dataTransfer?.setData('application/x-typstdocs-kind', kind);
	if (textKinds.includes(kind)) event.dataTransfer?.setData(intoEmptyLines, '');
	if (textKinds.includes(kind) || kind === 'bibliography')
		event.dataTransfer?.setData(betweenBlocks, '');
}

export function dragFile(event: DragEvent, path: string) {
	event.dataTransfer?.setData('application/x-typstdocs-file', path);
	if (/\.bib$/i.test(path)) event.dataTransfer?.setData(betweenBlocks, '');
}

export function dragReference(event: DragEvent, id: string) {
	event.dataTransfer?.setData('application/x-typstdocs-ref', id);
}

// Whether a drag carries a citation or cross-reference. Its value can be read only at the drop.
export function isReferenceDrag({ dataTransfer }: DragEvent) {
	return !!dataTransfer?.types.some((type) => /^application\/x-typstdocs-(cite|ref)$/.test(type));
}

export function draggedReference({ dataTransfer }: DragEvent) {
	const key = dataTransfer?.getData('application/x-typstdocs-cite');
	if (key) return { name: 'citation', value: key };
	const target = dataTransfer?.getData('application/x-typstdocs-ref');
	if (target) return { name: 'crossReference', value: target };
}

// Returns the block that a drag carries, unless it carries text or part of a block.
export function draggedBlock(doc: ProseMirrorNode, slice?: Slice) {
	const block = slice?.content.childCount === 1 ? slice.content.firstChild : null;
	if (!block?.isBlock || slice?.openStart || slice?.openEnd) return;
	return doc.type.contentMatch.matchType(block.type) ? block : undefined;
}

// The index of the panel whose image started the latest drag. ProseMirror drags the whole figure, and
// clears any data that is added to the event.
const grabbedPanels = new WeakMap<EditorView, number>();

function grabPanel(view: EditorView, event: DragEvent) {
	grabbedPanels.delete(view);
	if (!(event.target instanceof HTMLImageElement)) return;
	const panel = event.target.closest('.panel');
	const panels = panel?.closest('[data-kind="figure"]')?.querySelectorAll('.panel');
	if (panel && panels) grabbedPanels.set(view, [...panels].indexOf(panel));
}

// Returns the index of the dragged image in its figure, if a figure is dragged by an image.
export function draggedPanel(view: EditorView) {
	const block = draggedBlock(view.state.doc, view.dragging?.slice);
	return block?.type.name === 'figure' ? grabbedPanels.get(view) : undefined;
}

// Finds where an image dropped on a figure goes, and the line that shows it. The upper and lower
// edges of a row lead to a new row. A figure without images has no line.
export function panelPlace(
	figure: Element,
	{ clientX: x, clientY: y }: DragEvent
): { place: PanelPlace; line?: DOMRect } {
	const rows = [...figure.querySelectorAll('.panels')];
	const boxes = rows.map((row) => row.getBoundingClientRect());
	const last = boxes.at(-1);
	if (!last) return { place: { row: 0 } };
	const between = (row: number) => {
		const top = row < boxes.length ? boxes[row].top - 4 : last.bottom + 2;
		return { place: { row }, line: new DOMRect(last.left, top, last.width, 2) };
	};
	const row = boxes.findIndex((box) => y <= box.bottom);
	if (row < 0) return between(rows.length);
	const { top, bottom, height } = boxes[row];
	const edge = Math.min(height / 4, 40);
	if (y < top + edge) return between(row);
	if (y > bottom - edge) return between(row + 1);
	const panels = [...rows[row].children].map((panel) => panel.getBoundingClientRect());
	const column = panels.filter((box) => (box.left + box.right) / 2 < x).length;
	const left = column ? panels[column - 1].right + 2 : panels[0].left - 4;
	return { place: { row, column }, line: new DOMRect(left, top, 2, height) };
}

// ProseMirror decides at the drop whether to move or copy, by the same key.
const copyKey = /Mac|iP(hone|ad|od)/.test(globalThis.navigator?.platform) ? 'altKey' : 'ctrlKey';

// Finds the boundary between top-level blocks that is nearest to a height on the screen. Unlike
// ProseMirror's dropPoint, it ignores which part of a line the pointer is over.
export function nearestBoundary(view: EditorView, y: number) {
	let position = 0;
	let bottom: number | undefined;
	for (const node of view.state.doc.children) {
		const dom = view.nodeDOM(position);
		// Figures shown in the margin lie outside the column of text. Collapsed blocks have no box.
		if (
			dom instanceof HTMLElement &&
			dom.getClientRects().length &&
			getComputedStyle(dom).position !== 'absolute'
		) {
			const box = dom.getBoundingClientRect();
			const last = position + node.nodeSize === view.state.doc.content.size;
			// Nothing goes below the empty paragraph that ends a manuscript.
			const blank = last && node.type.name === 'paragraph' && !node.childCount;
			if (blank || y <= (box.top + box.bottom) / 2)
				return { position, y: bottom === undefined ? box.top : (bottom + box.top) / 2 };
			bottom = box.bottom;
		}
		position += node.nodeSize;
	}
	return { position, y: bottom ?? view.dom.getBoundingClientRect().top };
}

// Finds the empty paragraph at a height on the screen. The last one includes the space below it.
export function emptyLine(view: EditorView, y: number) {
	const { doc } = view.state;
	let position = 0;
	for (const node of doc.children) {
		const end = position + node.nodeSize;
		const dom = node.type.name === 'paragraph' && !node.childCount && view.nodeDOM(position);
		if (dom instanceof HTMLElement && dom.getClientRects().length) {
			const box = dom.getBoundingClientRect();
			if (y >= box.top && (y <= box.bottom || end === doc.content.size))
				return { from: position, to: end, box };
		}
		position = end;
	}
}

// Shows where dragged content will land. Files dropped onto a matching block join that block.
export function showDropTarget() {
	let marked: Element | undefined;
	let outline: HTMLElement | undefined;

	function mark(target?: Element) {
		if (marked === target) return;
		marked?.classList.remove('drop-target');
		marked = target;
		marked?.classList.add('drop-target');
	}
	// Draws over the page, because the editor would redraw a paragraph whose class changed.
	function draw(view: EditorView, box: DOMRect, name: string) {
		const parent = view.dom.offsetParent;
		if (!parent) return;
		if (!outline) {
			outline = document.createElement('div');
			outline.style.cssText = 'position: absolute; pointer-events: none;';
			parent.append(outline);
		}
		outline.className = name;
		const outer = parent.getBoundingClientRect();
		outline.style.left = box.left - outer.left - parent.clientLeft + 'px';
		outline.style.top = box.top - outer.top - parent.clientTop + 'px';
		outline.style.width = box.width + 'px';
		outline.style.height = box.height + 'px';
	}
	// Draws across the column of text.
	function drawAcross(view: EditorView, top: number, height: number, name: string) {
		const { left, width } = view.dom.getBoundingClientRect();
		draw(view, new DOMRect(left, top, width, height), name);
	}
	function clear() {
		mark();
		outline?.remove();
		outline = undefined;
	}

	return [
		new Plugin({
			view() {
				window.addEventListener('dragend', clear);
				return {
					destroy() {
						window.removeEventListener('dragend', clear);
						clear();
					}
				};
			},
			props: {
				handleDOMEvents: {
					dragstart(view, event) {
						grabPanel(view, event);
						return false;
					},
					dragover(view, event) {
						const types = event.dataTransfer?.types ?? [];
						const over = event.target instanceof Element ? event.target : undefined;
						const figure = over?.closest('[data-kind="figure"]');
						if (figure && view.editable && draggedPanel(view) !== undefined) {
							const { line } = panelPlace(figure, event);
							if (line) draw(view, line, 'drop-cursor');
							else clear();
							mark(line ? undefined : figure);
							event.stopImmediatePropagation();
							return false;
						}
						// Browsers also announce a file for a picture that is dragged inside the page.
						const outside = types.includes('Files') && !view.dragging;
						const between =
							types.includes(betweenBlocks) ||
							(outside && !figure) ||
							!!draggedBlock(view.state.doc, view.dragging?.slice);
						if (between && view.editable) {
							const y = event.clientY;
							const empty = types.includes(intoEmptyLines) ? emptyLine(view, y) : undefined;
							if (empty) drawAcross(view, empty.box.top, empty.box.height, 'drop-target');
							else drawAcross(view, nearestBoundary(view, y).y - 1, 2, 'drop-cursor');
							// Keeps the plugin below from also showing a cursor in the text.
							event.stopImmediatePropagation();
						}
						const file = outside || types.includes('application/x-typstdocs-file');
						const kind = between && !outside ? 'bibliography' : 'figure';
						mark((file && over?.closest('[data-kind="' + kind + '"]')) || undefined);
						return false;
					},
					dragleave(view, event) {
						if (!(event.relatedTarget instanceof Node) || !view.dom.contains(event.relatedTarget))
							clear();
						return false;
					},
					drop(view, event) {
						clear();
						if (view.dragging) view.dragging.move = !event[copyKey];
						// Browsers skip this event if the drop replaced the dragged element. Tiptap would then
						// take the next drop for a move from another editor and delete the selected block.
						setTimeout(() => window.dispatchEvent(new DragEvent('dragend')));
						return false;
					}
				}
			}
		}),
		dropCursor({ width: 2, color: false, class: 'drop-cursor' })
	];
}
