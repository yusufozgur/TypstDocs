import type { Node } from '@tiptap/pm/model';
import { Plugin, PluginKey, Selection, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { highlightKey, type Match } from './find.js';

type Fold = { id: string; position: number; from: number; to: number };
type Folding = { folded: Set<string>; decorations: DecorationSet };

const key = new PluginKey<Folding>('folding');

// Finds the blocks below each heading, up to the next heading of the same or a higher level. A
// references block has its own heading in exports, so it ends every section.
export function listFolds(doc: Node) {
	const folds: Fold[] = [];
	let open: { fold: Fold; level: number }[] = [];
	function close(level: number, position: number) {
		for (const item of open) if (item.level >= level) item.fold.to = position;
		open = open.filter((item) => item.level < level);
	}
	doc.forEach((node, position) => {
		const kind = node.type.name;
		if (kind === 'title' || kind === 'bibliography') close(1, position);
		if (kind !== 'heading') return;
		const level = Number(node.attrs.level);
		close(level, position);
		const fold = { id: String(node.attrs.id), position, from: position + node.nodeSize, to: 0 };
		folds.push(fold);
		open.push({ fold, level });
	});
	close(1, doc.content.size);
	return folds.filter(({ from, to }) => to > from);
}

/** Tells whether the block at this position is in a collapsed section. */
export function isHidden(state: EditorState, position: number) {
	const folded = key.getState(state)?.folded;
	if (!folded?.size) return false;
	return listFolds(state.doc).some(
		({ id, from, to }) => folded.has(id) && position >= from && position < to
	);
}

function decorate(doc: Node, folds: Fold[], folded: Set<string>) {
	const decorations: Decoration[] = [];
	let hiddenUntil = 0;
	for (const { id, position, from, to } of folds) {
		if (position < hiddenUntil) continue;
		const closed = folded.has(id);
		const level = String(doc.nodeAt(position)!.attrs.level);
		decorations.push(
			Decoration.widget(position, (view) => createArrow(view, id, level, closed), {
				key: ['fold', id, level, closed].join(' '),
				side: -1,
				ignoreSelection: true,
				stopEvent: () => true
			})
		);
		if (!closed) continue;
		hiddenUntil = to;
		doc.nodesBetween(from, to, (node, start) => {
			decorations.push(Decoration.node(start, start + node.nodeSize, { class: 'folded' }));
			return false;
		});
	}
	return DecorationSet.create(doc, decorations);
}

function createArrow(view: EditorView, id: string, level: string, closed: boolean) {
	const mark = document.createElement('div');
	mark.className = 'fold-mark';
	mark.dataset.level = level;
	const button = document.createElement('button');
	button.type = 'button';
	button.className = 'fold-arrow';
	button.title = closed ? 'Expand section' : 'Collapse section';
	button.setAttribute('aria-label', button.title);
	button.setAttribute('aria-expanded', String(!closed));
	// Keeps the cursor in the text.
	button.addEventListener('mousedown', (event) => event.preventDefault());
	button.addEventListener('click', () => toggle(view, id));
	mark.append(button);
	return mark;
}

function toggle(view: EditorView, id: string) {
	const { doc, selection, tr } = view.state;
	const fold = listFolds(doc).find((item) => item.id === id);
	if (!fold) return;
	// The cursor must not stay behind in hidden text.
	const inside = (position: number) => position >= fold.from && position <= fold.to;
	if (inside(selection.from) || inside(selection.to))
		tr.setSelection(Selection.near(doc.resolve(fold.from - 1), -1));
	view.dispatch(tr.setMeta(key, id));
}

// Lets an author collapse sections. This only changes the view, never the manuscript. A section
// opens again when the cursor or a search match enters it, so nobody edits text unseen.
export function foldSections() {
	const start = (state: EditorState): Folding => {
		const folded = new Set<string>();
		return { folded, decorations: decorate(state.doc, listFolds(state.doc), folded) };
	};
	return new Plugin<Folding>({
		key,
		state: {
			init: (_config, state) => start(state),
			apply(transaction, before) {
				const toggled = transaction.getMeta(key) as string | undefined;
				const found = transaction.getMeta(highlightKey) as { current?: Match } | undefined;
				if (!transaction.docChanged && !transaction.selectionSet && !toggled && !found)
					return before;
				const folds = listFolds(transaction.doc);
				const folded = new Set(before.folded);
				if (toggled && !folded.delete(toggled)) folded.add(toggled);
				const { from, to } = transaction.selection;
				const places = [from, to];
				if (found?.current) places.push(found.current.from);
				for (const fold of folds)
					if (places.some((place) => place > fold.from && place < fold.to)) folded.delete(fold.id);
					// A selected block starts where the section does.
					else if (from === fold.from && to > from) folded.delete(fold.id);
				const same = folded.size === before.folded.size && !toggled;
				if (same && !transaction.docChanged) return before;
				return { folded, decorations: decorate(transaction.doc, folds, folded) };
			}
		},
		props: {
			decorations(state) {
				return this.getState(state)?.decorations;
			}
		}
	});
}
