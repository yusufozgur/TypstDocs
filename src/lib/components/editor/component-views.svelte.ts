import { Extension } from '@tiptap/core';
import { NodeSelection, Plugin, Selection } from '@tiptap/pm/state';
import type { Attrs } from '@tiptap/pm/model';
import { closeHistory, redo, undo } from '@tiptap/pm/history';
import type { NodeViewConstructor } from '@tiptap/pm/view';
import { mount, unmount } from 'svelte';
import AuthorsBlock from './AuthorsBlock.svelte';
import ContentsBlock from './ContentsBlock.svelte';
import { changeAuthors } from './authors-history.js';
import { dragReference } from './drop-cursor.js';
import { offerHeadingReferences } from './heading-references.js';
import { equationView } from './equations.svelte.js';
import type { FormattedReferences } from './formatted-references.svelte.js';
import TableCaption from './TableCaption.svelte';
import FigureBlock from './FigureBlock.svelte';
import ReferencesBlock from './ReferencesBlock.svelte';
import { plainText } from '#lib/document/linked-text.js';
import type { CaptionText, LinkedText, Panel } from '#lib/document/typdoc.generated.js';
import type { References } from './caption-items.js';
import type { BibSources } from './bib-sources.svelte.js';
import type { ManuscriptSession } from './session.svelte.js';
import type { Section } from './extensions.js';
import { continueAfter } from './structure-commands.js';

type Fields = {
	attrs: () => Attrs;
	update: (attrs: Attrs) => void;
	// Continues writing after the block.
	leave: () => void;
	undo: (redo: boolean) => void;
	setAuthors: (before: LinkedText[], after: LinkedText[]) => void;
	// Counts the blocks of the same type before this one.
	index: () => number;
};

function onControl(target: EventTarget | null) {
	return (
		target instanceof Element &&
		!!target.closest('input, textarea, button, label, .text-field, .picker, .resize, .entries')
	);
}

function componentView(
	render: (target: HTMLElement, fields: Fields) => Record<string, unknown>
): NodeViewConstructor {
	return (initial, view, getPos) => {
		let node = $state.raw(initial);
		const dom = document.createElement(initial.type.name === 'figure' ? 'figure' : 'div');
		dom.dataset.kind = initial.type.name;
		// Selecting text inside a control or a list of references must not drag the whole block.
		dom.addEventListener('pointerdown', (event) => (dom.draggable = !onControl(event.target)));
		const component = render(dom, {
			attrs: () => node.attrs,
			update(attrs) {
				const position = getPos();
				if (position === undefined || !view.editable) return;
				const { selection, tr } = view.state;
				// Typing in a caption is undone in groups, but each change to the images on its own.
				if (attrs.panels) closeHistory(tr);
				tr.setNodeMarkup(position, undefined, { ...node.attrs, ...attrs });
				if (selection instanceof NodeSelection && selection.from === position)
					tr.setSelection(NodeSelection.create(tr.doc, position));
				view.dispatch(tr);
			},
			leave() {
				const position = getPos();
				if (position === undefined) return;
				continueAfter(position + node.nodeSize)(view.state, view.dispatch, view);
				view.focus();
			},
			undo: (again) => void (again ? redo : undo)(view.state, view.dispatch),
			setAuthors: (before, after) => view.dispatch(changeAuthors(view.state, before, after)),
			index() {
				let count = 0;
				view.state.doc.nodesBetween(0, getPos() ?? 0, (other, position) => {
					if (other.type === node.type && position < (getPos() ?? 0)) count++;
				});
				return count;
			}
		});
		return {
			dom,
			update(next) {
				if (next.type !== node.type) return false;
				node = next;
				return true;
			},
			stopEvent: (event) => !/^drag|^drop$/.test(event.type) && onControl(event.target),
			ignoreMutation: () => true,
			destroy: () => void unmount(component)
		};
	};
}

// Shows the caption above the table and leaves the cells to the editor.
function tableView(session: ManuscriptSession, references: References): NodeViewConstructor {
	return (initial, view, getPos) => {
		let node = $state.raw(initial);
		const dom = document.createElement('div');
		dom.className = 'table';
		const heading = document.createElement('div');
		heading.contentEditable = 'false';
		const table = document.createElement('table');
		const contentDOM = document.createElement('tbody');
		table.append(contentDOM);
		dom.append(heading, table);
		const component = mount(TableCaption, {
			target: heading,
			props: {
				references,
				get caption() {
					return node.attrs.caption as CaptionText;
				},
				get writable() {
					return !!session.token;
				},
				update(attrs: Attrs) {
					const position = getPos();
					if (position === undefined || !view.editable) return;
					view.dispatch(
						view.state.tr.setNodeMarkup(position, undefined, { ...node.attrs, ...attrs })
					);
				},
				leave() {
					const position = getPos();
					if (position === undefined) return;
					const cell = Selection.near(view.state.doc.resolve(position + 1));
					view.dispatch(view.state.tr.setSelection(cell));
					view.focus();
				},
				undo: (again) => void (again ? redo : undo)(view.state, view.dispatch)
			}
		});
		return {
			dom,
			contentDOM,
			update(next) {
				if (next.type !== node.type) return false;
				node = next;
				return true;
			},
			stopEvent: (event) => event.target instanceof Node && heading.contains(event.target),
			ignoreMutation: (mutation) => !contentDOM.contains(mutation.target),
			destroy: () => void unmount(component)
		};
	};
}

// The page shows the number of a footnote, and its text only in the margin.
const footnoteNodeView: NodeViewConstructor = (initial) => {
	const dom = document.createElement('span');
	dom.dataset.kind = 'footnote';
	const note = document.createElement('span');
	note.className = 'margin-note';
	dom.append(note);
	const show = (text: string) => (dom.title = note.textContent = text || 'Empty footnote');
	show(plainText(initial.attrs.note as LinkedText));
	return {
		dom,
		update(next) {
			if (next.type !== initial.type) return false;
			show(plainText(next.attrs.note as LinkedText));
			return true;
		}
	};
};

export function componentViews(
	session: ManuscriptSession,
	sources: BibSources,
	relative: (path: string) => string,
	resolve: (src: string) => string,
	filesChanged: () => void,
	formatted: FormattedReferences,
	references: References,
	contents: () => Section[],
	jump: (position: number) => void,
	refer: (id: string) => void
) {
	const nodeViews = {
		equation: equationView(refer),
		inlineEquation: equationView(refer),
		footnote: footnoteNodeView,
		table: tableView(session, references),
		authors: componentView((target, { setAuthors, leave, undo }) =>
			mount(AuthorsBlock, {
				target,
				props: {
					session,
					leave,
					undo,
					update: (names: LinkedText[]) => setAuthors(session.authors, names)
				}
			})
		),
		contents: componentView((target) =>
			mount(ContentsBlock, {
				target,
				props: {
					jump,
					get entries() {
						return contents();
					}
				}
			})
		),
		figure: componentView((target, { attrs, update, leave, undo }) =>
			mount(FigureBlock, {
				target,
				props: {
					session,
					references,
					relative,
					resolve,
					update,
					leave,
					undo,
					refer: () => refer(String(attrs().id)),
					dragReference: (event: DragEvent) => dragReference(event, String(attrs().id)),
					get panels() {
						return attrs().panels as Panel[];
					},
					get caption() {
						return attrs().caption as CaptionText;
					}
				}
			})
		),
		bibliography: componentView((target, { attrs, update, index }) =>
			mount(ReferencesBlock, {
				target,
				props: {
					session,
					sources,
					relative,
					filesChanged,
					choose: (files: string[]) => update({ files }),
					get entries() {
						return formatted.lists.length ? (formatted.lists[index()] ?? []) : [];
					},
					get problem() {
						return formatted.problem;
					},
					get files() {
						return attrs().files as string[];
					}
				}
			})
		)
	};
	return Extension.create({
		name: 'componentViews',
		addProseMirrorPlugins: () => [
			new Plugin({ props: { nodeViews } }),
			offerHeadingReferences(refer)
		]
	});
}
