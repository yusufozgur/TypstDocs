import {
	blocks,
	citationText,
	isEmptyHeading,
	numbered,
	referenceable,
	type Citation
} from '#lib/document/academic.js';
import { plainText } from '#lib/document/linked-text.js';
import type { LinkedText } from '#lib/document/typdoc.generated.js';
import { Extension, isAndroid, isiOS, resolveFocusPosition } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { NodeSelection, Plugin, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { tableEditing } from '@tiptap/pm/tables';
import { showDropTarget } from './drop-cursor.js';
import { formatNumber } from './heading-numbers.svelte.js';
import { highlightBroken } from './broken-references.js';
import { lostName, rememberLostNames } from './lost-names.js';
import { keepChosenStyles } from './chosen-styles.js';
import { suggestEquations } from './typed-equation.js';
import { showCitationNames } from './citation-names.js';
import { showSelectedItems } from './selected-items.js';
import { enclosing } from './enclose.js';
import { answerPhoneKey, leaveItem } from './phone-keys.js';
import { highlightMatches } from './find.js';
import { foldSections } from './folding.js';
import { preparePaste } from './clipboard.js';
import { copiedText, copySerializer } from './copied-text.js';
import { structureShortcuts } from './structure-commands.js';
import { history, undo, redo } from '@tiptap/pm/history';

// The elements that a cross-reference can point to. An empty heading has nothing to show.
function listTargets(doc: Node, sections = listSections(doc)) {
	return sections.filter(
		({ id, kind, position }) =>
			id && !(kind === 'heading' && isEmptyHeading(doc.nodeAt(position - 1)!))
	);
}

// Returns a function that names the target of a cross-reference.
function referenceNames(doc: Node, sections?: Section[]) {
	const titles = new Map(listTargets(doc, sections).map(({ id, title }) => [id, title]));
	return (id: string) => {
		const lost = lostName(id);
		return titles.get(id) ?? (lost ? 'Missing: ' + lost : 'Missing reference');
	};
}

function nameTargets(doc: Node) {
	return new Map(
		listTargets(doc).map(({ id, title, detail }) => {
			const name = title + (detail ? ': ' + detail : '');
			return [id, name.length > 60 ? name.slice(0, 59) + '…' : name];
		})
	);
}

function numberDecorations(doc: Node) {
	const sections = listSections(doc);
	const nameOf = referenceNames(doc, sections);
	const references: { pos: number; node: Node }[] = [];
	const footnotes: Decoration[] = [];
	doc.descendants((node, pos) => {
		if (node.type.name === 'crossReference') references.push({ pos, node });
		if (node.type.name === 'footnote')
			footnotes.push(
				Decoration.node(pos, pos + node.nodeSize, {
					style: '--number: "' + (footnotes.length + 1) + '"'
				})
			);
	});
	return DecorationSet.create(doc, [
		// The page shows the numbers of headings in the chosen style.
		...sections.flatMap(({ kind, counts, position, title }) => {
			if (kind === 'abstract') return [];
			// Exports show only the number of an equation, in parentheses.
			if (kind === 'equation') {
				const number = '(' + title.split(' ').at(-1)! + ')';
				return Decoration.node(position, position + doc.nodeAt(position)!.nodeSize, {
					style: '--number: "' + number + '"'
				});
			}
			// Captions and the title of a references block read their number from this property.
			if (kind !== 'heading')
				return Decoration.node(position, position + doc.nodeAt(position)!.nodeSize, {
					style: '--number: "' + (counts ? formatNumber(counts, 'decimal') : title) + '"'
				});
			const heading = doc.nodeAt(position - 1);
			if (!heading) return [];
			return Decoration.node(position - 1, position - 1 + heading.nodeSize, {
				'data-decimal': formatNumber(counts!, 'decimal'),
				'data-letters': formatNumber(counts!, 'letters')
			});
		}),
		...footnotes,
		...placeCursors(doc),
		...references.map(({ pos, node }) =>
			Decoration.node(pos, pos + node.nodeSize, {
				'data-reference-title': '[' + nameOf(String(node.attrs.target)) + ']'
			})
		)
	]);
}

// The plain text of a copy. It replaces Tiptap's, which leaves out equations and citations.
export function copySelection(view: EditorView) {
	const { doc, selection } = view.state;
	return copiedText(doc, selection, referenceNames(doc));
}

// Browsers attach the cursor to the last text inside the item before it, which has another size or
// height. An invisible character after each equation, citation or other inline item gives the
// cursor text of the paragraph instead.
function cursorPlace() {
	const place = document.createElement('span');
	// This character has no width and, unlike a zero-width space, does not allow a line break.
	place.textContent = '\u2060';
	place.className = 'cursor-place';
	return place;
}

// Keyboards of phones count that character as text and may delete it instead of the letter after it.
// The browser would then delete the whole item. This deletes the letter before the cursor.
function keepItemBefore(view: EditorView, event: InputEvent) {
	if (event.inputType !== 'deleteContentBackward' || !view.editable) return false;
	const start = event.getTargetRanges()[0]?.startContainer;
	const element = start instanceof Element ? start : start?.parentElement;
	const { empty, from, $from } = view.state.selection;
	const text = $from.nodeBefore?.text;
	if (!element?.closest('.cursor-place') || !empty || !text) return false;
	const letter = [...new Intl.Segmenter().segment(text)].at(-1)!.segment;
	event.preventDefault();
	view.dispatch(view.state.tr.delete(from - letter.length, from).scrollIntoView());
	return true;
}
function placeCursors(doc: Node) {
	const places: Decoration[] = [];
	doc.descendants((node, pos) => {
		if (node.isInline && node.isAtom && !node.isText && node.type.name !== 'hardBreak')
			places.push(Decoration.widget(pos + 1, cursorPlace, { side: -1, key: 'cursor-place' }));
	});
	return places;
}

// Text typed while a reference, citation or other inline item is selected goes after it. By default
// it would replace the item, which a tap on a touch screen selects easily.
function keepSelectedItem(view: EditorView) {
	const { selection, doc, tr } = view.state;
	if (view.editable && selection instanceof NodeSelection && selection.node.isInline)
		view.dispatch(tr.setSelection(TextSelection.create(doc, selection.to)));
	return false;
}

export const editing = Extension.create({
	name: 'editing',
	addCommands() {
		return {
			// Tiptap moves the focus in the next frame. That loses what is typed until then, and takes
			// the focus away from a field that was clicked in the meantime.
			focus:
				(position = null, options) =>
				({ editor, view, tr, dispatch }) => {
					if (position === false || (position === null && view.hasFocus())) return true;
					if (!dispatch) return true;
					const selection = resolveFocusPosition(tr.doc, position);
					if (selection) tr.setSelection(selection);
					// Phones open the keyboard only during the tap.
					if (isiOS() || isAndroid()) view.dom.focus();
					// The other commands of a chain come first.
					queueMicrotask(() => {
						if (editor.isDestroyed) return;
						view.focus();
						if (options?.scrollIntoView !== false) editor.commands.scrollIntoView();
					});
					return true;
				}
		};
	},
	addProseMirrorPlugins() {
		return [
			history(),
			tableEditing(),
			highlightMatches(),
			// The plugins below show these names.
			rememberLostNames(nameTargets),
			highlightBroken(),
			showCitationNames(),
			showSelectedItems(),
			keepChosenStyles(),
			suggestEquations(),
			foldSections(),
			...showDropTarget(),
			new Plugin<DecorationSet>({
				state: {
					init: (_config, state) => numberDecorations(state.doc),
					apply: (transaction, decorations) =>
						transaction.docChanged ? numberDecorations(transaction.doc) : decorations
				},
				props: {
					decorations(state) {
						return this.getState(state);
					}
				}
			}),
			new Plugin({
				props: {
					clipboardSerializer: copySerializer(this.editor.schema, (id) =>
						referenceNames(this.editor.state.doc)(id)
					),
					handleDOMEvents: {
						// Clicking a block would let the browser focus the editor and scroll to the old cursor.
						mousedown(view) {
							if (view.editable && !view.hasFocus()) view.focus();
						},
						keydown: leaveItem,
						// Keyboards on a screen do not send a keypress.
						keypress: (view, event) =>
							enclosing.keypress(view, event) ||
							(!event.ctrlKey && !event.metaKey && keepSelectedItem(view)),
						compositionstart: keepSelectedItem,
						beforeinput: (view, event) =>
							enclosing.beforeinput(view, event) ||
							answerPhoneKey(view, event) ||
							keepItemBefore(view, event) ||
							(event.inputType === 'insertText' && keepSelectedItem(view))
					},
					// Moved content keeps its ids, so that references to it still work.
					transformPasted: (slice, view) =>
						view.dragging?.move ? slice : preparePaste(slice, view.state.doc)
				},
				appendTransaction(transactions, _old, state) {
					if (!transactions.some((tr) => tr.docChanged)) return null;
					const targets: { node: Node; pos: number }[] = [];
					// The first element with an id keeps it, or the first one with text.
					const owners = new Map<string, Node>();
					state.doc.descendants((node, pos) => {
						if (!referenceable.includes(node.type.name)) return;
						targets.push({ node, pos });
						const id = node.attrs.id as string;
						const owner = owners.get(id);
						if (!owner || (isEmptyHeading(owner) && !isEmptyHeading(node))) owners.set(id, node);
					});
					const tr = state.tr;
					// Enter, or an element inserted in the middle, splits the abstract. A manuscript has only
					// one, so the rest becomes a paragraph.
					let abstract = false;
					state.doc.forEach((node, pos) => {
						if (node.type.name !== 'abstract') return;
						if (abstract) tr.setNodeMarkup(pos, state.schema.nodes.paragraph);
						abstract = true;
					});
					for (const { node, pos } of targets)
						if (!node.attrs.id || owners.get(node.attrs.id as string) !== node)
							tr.setNodeMarkup(pos, undefined, { ...node.attrs, id: crypto.randomUUID() });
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
		// Tiptap fails to split a heading or code block while the selection continues in a quote or a list.
		const splitSelection = () => {
			const { $from, $to, empty } = this.editor.state.selection;
			if (empty || $from.parent.type.name === 'paragraph' || $from.sameParent($to)) return false;
			return this.editor.chain().deleteSelection().splitBlock().run();
		};
		return {
			...structure,
			Enter: () => exitTitle() || splitSelection() || structure.Enter(),
			'Shift-Enter': exitTitle,
			'Mod-z': () => run(undo),
			'Mod-Shift-z': () => run(redo),
			'Mod-y': () => run(redo)
		};
	}
});

export type Section = {
	// Empty for the abstract and references, which cross-references cannot point to.
	id: string;
	// The type of the node.
	kind: string;
	level: number;
	title: string;
	// How many headings of each level precede and include this one. References count as level 1.
	counts?: number[];
	// The caption of a figure or table, or the source of an equation.
	detail?: string;
	position: number;
};

// Lists what a cross-reference can point to, the abstract and references blocks. Numbered blocks sit below their section and are
// counted by type in document order, as Typst counts them.
export function listSections(doc: Node) {
	const sections: Section[] = [];
	const counts: Record<string, number> = {};
	let headings: number[] = [];
	let level = 0;
	doc.descendants((node, pos) => {
		const kind = node.type.name;
		const id = node.attrs.id as string;
		if (kind === 'heading') {
			level = Number(node.attrs.level);
			headings = Array.from({ length: level }, (_, i) => headings[i] ?? 0);
			headings[level - 1]++;
			const title =
				node.textBetween(0, node.content.size, '', ({ type, attrs }) =>
					type.name === 'inlineEquation' ? String(attrs.source).trim() : ''
				) || 'Untitled section';
			sections.push({ id, kind, level, title, counts: headings, position: pos + 1 });
		} else if (Object.hasOwn(numbered, kind)) {
			const { label, detail } = numbered[kind];
			const value = node.attrs[detail] as string | LinkedText | undefined;
			counts[kind] = (counts[kind] ?? 0) + 1;
			sections.push({
				id,
				kind,
				level: level + 1,
				title: label + ' ' + counts[kind],
				detail: typeof value === 'string' ? value : plainText(value ?? []),
				position: pos
			});
		} else if (kind === 'abstract') {
			sections.push({ id: '', kind, level: 1, title: blocks[kind], position: pos });
		} else if (kind === 'bibliography') {
			// References are a section of their own, numbered like a heading of level 1.
			level = 1;
			headings = [(headings[0] ?? 0) + 1];
			sections.push({ id: '', kind, level, title: blocks[kind], counts: headings, position: pos });
		}
	});
	return sections;
}

// A place that cites a section, figure, table, equation or bibliography entry, with the text around it.
export type Use = { position: number; before: string; mark: string; after: string };

// Groups citations and cross-references by citation key or target.
export function listUses(doc: Node) {
	const uses: Record<string, Use[]> = Object.create(null) as Record<string, Use[]>;
	const nameOf = referenceNames(doc);
	doc.descendants((node, position, parent) => {
		const citation = node.type.name === 'citation';
		if (!parent || (!citation && node.type.name !== 'crossReference')) return;
		const target = String(citation ? node.attrs.key : node.attrs.target);
		const start = doc.resolve(position).parentOffset;
		const end = parent.content.size;
		const read = (from: number, to: number) => parent.textBetween(from, to, ' ', '…');
		(uses[target] ??= []).push({
			position,
			before: (start > 40 ? '…' : '') + read(Math.max(0, start - 40), start),
			mark: citation ? citationText(node.attrs as Citation) : '[' + nameOf(target) + ']',
			after: read(start + 1, Math.min(end, start + 31)) + (end > start + 31 ? '…' : '')
		});
	});
	return uses;
}
