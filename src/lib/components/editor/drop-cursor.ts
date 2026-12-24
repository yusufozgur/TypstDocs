import { Fragment, Slice } from '@tiptap/pm/model';
import { dropCursor } from '@tiptap/pm/dropcursor';
import { Plugin } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';

// Browsers reveal only the types of dragged data until the drop, so this type marks the
// elements that go between blocks instead of into the text.
const betweenBlocks = 'application/x-typstdocs-between';

export function dragElement(event: DragEvent, kind: string) {
	event.dataTransfer?.setData('application/x-typstdocs-kind', kind);
	if (kind === 'title' || kind === 'bibliography') event.dataTransfer?.setData(betweenBlocks, '');
}

export function dragFile(event: DragEvent, path: string) {
	event.dataTransfer?.setData('application/x-typstdocs-file', path);
	if (/\.bib$/i.test(path)) event.dataTransfer?.setData(betweenBlocks, '');
}

// Shows where dragged content will land. Files dropped onto a matching block join that block.
export function showDropTarget() {
	let marked: Element | undefined;
	// Stands in for the dragged element so that the cursor snaps to block boundaries.
	let standIn: EditorView['dragging'] = null;

	function mark(target?: Element) {
		if (marked === target) return;
		marked?.classList.remove('drop-target');
		marked = target;
		marked?.classList.add('drop-target');
	}
	function clear(view: EditorView) {
		mark();
		if (standIn && view.dragging === standIn) view.dragging = null;
		standIn = null;
	}

	return [
		new Plugin({
			view(view) {
				const end = () => clear(view);
				window.addEventListener('dragend', end);
				return {
					destroy() {
						window.removeEventListener('dragend', end);
						end();
					}
				};
			},
			props: {
				handleDOMEvents: {
					dragover(view, event) {
						const types = event.dataTransfer?.types ?? [];
						const between = types.includes(betweenBlocks);
						if (between && !view.dragging) {
							const block = view.state.schema.nodes.bibliography.create();
							standIn = { slice: new Slice(Fragment.from(block), 0, 0), move: false };
							view.dragging = standIn;
						}
						const file = types.includes('application/x-typstdocs-file');
						const kind = between ? 'bibliography' : 'figure';
						const target = file && event.target instanceof Element ? event.target : undefined;
						mark(target?.closest('[data-kind="' + kind + '"]') ?? undefined);
						return false;
					},
					dragleave(view, event) {
						if (!(event.relatedTarget instanceof Node) || !view.dom.contains(event.relatedTarget))
							clear(view);
						return false;
					},
					drop(view) {
						clear(view);
						return false;
					}
				}
			}
		}),
		dropCursor({ width: 2, color: false, class: 'drop-cursor' })
	];
}
