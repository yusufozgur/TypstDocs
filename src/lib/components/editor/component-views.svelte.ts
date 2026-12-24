import { Extension } from '@tiptap/core';
import { NodeSelection, Plugin, Selection } from '@tiptap/pm/state';
import type { Attrs } from '@tiptap/pm/model';
import { redo, undo } from '@tiptap/pm/history';
import type { NodeViewConstructor } from '@tiptap/pm/view';
import { mount, unmount } from 'svelte';
import AuthorsBlock from './AuthorsBlock.svelte';
import { equationView } from './equations.svelte.js';
import FigureBlock from './FigureBlock.svelte';
import ReferencesBlock from './ReferencesBlock.svelte';
import type { Panel } from '#lib/document/typdoc.generated.js';
import type { BibSources } from './bib-sources.svelte.js';
import type { ManuscriptSession } from './session.svelte.js';

type Fields = {
	attrs: () => Attrs;
	update: (attrs: Attrs) => void;
	// Continues writing after the block.
	leave: () => void;
	undo: (redo: boolean) => void;
};

function onControl(target: EventTarget | null) {
	return (
		target instanceof Element &&
		!!target.closest('input, textarea, button, label, .picker, .resize')
	);
}

function componentView(
	render: (target: HTMLElement, fields: Fields) => Record<string, unknown>
): NodeViewConstructor {
	return (initial, view, getPos) => {
		let node = $state.raw(initial);
		const dom = document.createElement(initial.type.name === 'figure' ? 'figure' : 'div');
		dom.dataset.kind = initial.type.name;
		// Selecting text inside a control must not drag the whole block.
		dom.addEventListener('pointerdown', (event) => (dom.draggable = !onControl(event.target)));
		const component = render(dom, {
			attrs: () => node.attrs,
			update(attrs) {
				const position = getPos();
				if (position === undefined || !view.editable) return;
				const { selection, tr } = view.state;
				tr.setNodeMarkup(position, undefined, { ...node.attrs, ...attrs });
				if (selection instanceof NodeSelection && selection.from === position)
					tr.setSelection(NodeSelection.create(tr.doc, position));
				view.dispatch(tr);
			},
			leave() {
				const position = getPos();
				if (position === undefined) return;
				const after = view.state.doc.resolve(position + node.nodeSize);
				view.dispatch(view.state.tr.setSelection(Selection.near(after)));
				view.focus();
			},
			undo: (again) => void (again ? redo : undo)(view.state, view.dispatch)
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

export function componentViews(
	session: ManuscriptSession,
	sources: BibSources,
	relative: (path: string) => string,
	resolve: (src: string) => string,
	filesChanged: () => void,
	// The citation keys in the manuscript, and a number that changes with the BibTeX files.
	citations: () => { keys: string[]; version: number }
) {
	const nodeViews = {
		equation: equationView,
		inlineEquation: equationView,
		authors: componentView((target) => mount(AuthorsBlock, { target, props: { session } })),
		figure: componentView((target, { attrs, ...actions }) =>
			mount(FigureBlock, {
				target,
				props: {
					session,
					relative,
					resolve,
					...actions,
					get panels() {
						return attrs().panels as Panel[];
					},
					get caption() {
						return attrs().caption as string;
					}
				}
			})
		),
		bibliography: componentView((target, { attrs, update }) =>
			mount(ReferencesBlock, {
				target,
				props: {
					session,
					sources,
					relative,
					filesChanged,
					choose: (files: string[]) => update({ files }),
					get citations() {
						return citations();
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
		addProseMirrorPlugins: () => [new Plugin({ props: { nodeViews } })]
	});
}
