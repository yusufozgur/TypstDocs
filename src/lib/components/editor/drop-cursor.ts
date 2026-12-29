import { dropCursor } from '@tiptap/pm/dropcursor';
import type { Node as ProseMirrorNode, Slice } from '@tiptap/pm/model';
import { Plugin } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';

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

// Returns the block that a drag carries, unless it carries text or part of a block.
export function draggedBlock(doc: ProseMirrorNode, slice?: Slice) {
	const block = slice?.content.childCount === 1 ? slice.content.firstChild : null;
	if (!block?.isBlock || slice?.openStart || slice?.openEnd) return;
	return doc.type.contentMatch.matchType(block.type) ? block : undefined;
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
	function draw(view: EditorView, top: number, height: number, name: string) {
		const parent = view.dom.offsetParent;
		if (!parent) return;
		if (!outline) {
			outline = document.createElement('div');
			outline.style.cssText = 'position: absolute; pointer-events: none;';
			parent.append(outline);
		}
		outline.className = name;
		const outer = parent.getBoundingClientRect();
		const inner = view.dom.getBoundingClientRect();
		outline.style.left = inner.left - outer.left - parent.clientLeft + 'px';
		outline.style.top = top - outer.top - parent.clientTop + 'px';
		outline.style.width = inner.width + 'px';
		outline.style.height = height + 'px';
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
					dragover(view, event) {
						const types = event.dataTransfer?.types ?? [];
						const over = event.target instanceof Element ? event.target : undefined;
						// Browsers also announce a file for a picture that is dragged inside the page.
						const outside = types.includes('Files') && !view.dragging;
						const between =
							types.includes(betweenBlocks) ||
							(outside && !over?.closest('[data-kind="figure"]')) ||
							!!draggedBlock(view.state.doc, view.dragging?.slice);
						if (between && view.editable) {
							const y = event.clientY;
							const empty = types.includes(intoEmptyLines) ? emptyLine(view, y) : undefined;
							if (empty) draw(view, empty.box.top, empty.box.height, 'drop-target');
							else draw(view, nearestBoundary(view, y).y - 1, 2, 'drop-cursor');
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
